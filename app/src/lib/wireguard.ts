import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule, type NativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

import type { WireGuardPeer } from './types';
import { buildWireGuardConfigText, isWireGuardKey, normalizeWireGuardPeer } from './wireguard-config';
import { setActiveVpnRoute } from './connection-routes';

type NativeState = { status: string; active: boolean; error?: string };
type WireGuardNative = InstanceType<NativeModule<{ state: (state: NativeState) => void }>> & {
  generateKeyPair(): Promise<{ privateKey: string; publicKey: string }>;
  status(): Promise<NativeState>;
  prepare(): Promise<boolean>;
  connect(configText: string): Promise<NativeState>;
  disconnect(): Promise<NativeState>;
};

const native = requireOptionalNativeModule<WireGuardNative>('DshWireGuard');
export const wireGuardSupported = Platform.OS === 'android' && native !== null && native !== undefined;

export interface WireGuardProfile {
  hostId: string;
  peer: WireGuardPeer;
  /** Host URL obtained after the tunnel is up, e.g. http://10.67.0.18:8790 */
  vpnBaseUrl: string;
  /** The paired LAN (or legacy fallback) URL used before switching to the tunnel. */
  directBaseUrl: string;
  createdAt: number;
}

export interface WireGuardKeyPair { privateKey: string; publicKey: string; }

export type WireGuardPhase = 'idle' | 'preparing' | 'connecting' | 'up' | 'down' | 'error';
export const useWireGuard = create<{ phase: WireGuardPhase; active: boolean; error?: string; supported: boolean; profile: WireGuardProfile | null }>(() => ({
  phase: 'idle', active: false, supported: wireGuardSupported, profile: null,
}));

native?.addListener('state', (state) => {
  useWireGuard.setState({ phase: state.status === 'up' ? 'up' : state.error ? 'error' : 'down', active: state.status === 'up', error: state.error });
});

// The connection store cannot read native storage, so publish the currently
// usable VPN route here whenever the native tunnel or the saved profile changes.
function publishActiveVpnRoute(state = useWireGuard.getState()): void {
  const profile = state.active ? state.profile : null;
  setActiveVpnRoute(profile ? { hostId: profile.hostId, vpnBaseUrl: profile.vpnBaseUrl, directBaseUrl: profile.directBaseUrl } : null);
}

useWireGuard.subscribe((state, previous) => {
  if (state.active !== previous.active || state.profile !== previous.profile) publishActiveVpnRoute(state);
});

const safeScope = (hostId: string) => hostId.replace(/[^A-Za-z0-9._-]/g, '_');
const keyStoreName = (hostId: string) => 'dshremote_wg_key_' + safeScope(hostId);
const profileStoreName = (hostId: string) => 'dshremote_wg_profile_' + safeScope(hostId);

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.split(/\n/).map((part) => part.trim()).filter(Boolean).slice(-1)[0] ?? 'WireGuard 操作失败';
}

export function setWireGuardError(error: unknown): void {
  useWireGuard.setState({ phase: 'error', active: false, error: friendlyError(error) });
}

/** Read a previously generated key pair; never creates one during restore. */
export async function loadWireGuardKeyPair(hostId: string): Promise<WireGuardKeyPair | null> {
  try {
    const raw = await SecureStore.getItemAsync(keyStoreName(hostId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WireGuardKeyPair>;
    return isWireGuardKey(parsed.privateKey) && isWireGuardKey(parsed.publicKey)
      ? { privateKey: parsed.privateKey, publicKey: parsed.publicKey } : null;
  } catch { return null; }
}

export async function loadOrCreateWireGuardKeyPair(hostId: string): Promise<WireGuardKeyPair> {
  if (!native) throw new Error('当前安装包不支持内置 WireGuard VPN');
  const existing = await loadWireGuardKeyPair(hostId);
  if (existing) return existing;
  const generated = await native.generateKeyPair();
  if (!isWireGuardKey(generated.privateKey) || !isWireGuardKey(generated.publicKey)) throw new Error('设备未能生成有效的 WireGuard 密钥');
  await SecureStore.setItemAsync(keyStoreName(hostId), JSON.stringify(generated));
  return generated;
}

export async function loadWireGuardProfile(hostId: string): Promise<WireGuardProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(profileStoreName(hostId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WireGuardProfile>;
    const peer = normalizeWireGuardPeer(parsed.peer);
    if (!peer || typeof parsed.vpnBaseUrl !== 'string' || typeof parsed.directBaseUrl !== 'string') return null;
    return { hostId, peer, vpnBaseUrl: parsed.vpnBaseUrl, directBaseUrl: parsed.directBaseUrl, createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : 0 };
  } catch { return null; }
}

export async function saveWireGuardProfile(profile: WireGuardProfile): Promise<void> {
  await AsyncStorage.setItem(profileStoreName(profile.hostId), JSON.stringify(profile));
  useWireGuard.setState({ profile });
}

export async function clearWireGuardProfile(hostId: string): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(profileStoreName(hostId)).catch(() => undefined),
    SecureStore.deleteItemAsync(keyStoreName(hostId)).catch(() => undefined),
  ]);
  useWireGuard.setState((state) => state.profile?.hostId === hostId ? { profile: null } : {});
}

export async function refreshWireGuardStatus(): Promise<NativeState> {
  if (!native) return { status: 'down', active: false };
  try {
    const state = await native.status();
    useWireGuard.setState({ phase: state.status === 'up' ? 'up' : state.error ? 'error' : 'down', active: state.status === 'up', error: state.error });
    return state;
  } catch (error) { setWireGuardError(error); return { status: 'down', active: false, error: friendlyError(error) }; }
}

/** Refresh native status and (when given a Host) the stored profile into the shared UI store. */
export async function refreshWireGuard(hostId?: string): Promise<NativeState> {
  const state = await refreshWireGuardStatus();
  const profile = hostId ? await loadWireGuardProfile(hostId) : null;
  useWireGuard.setState({ profile });
  return state;
}

/** Ask Android for the one-time VpnService consent. Returns false when the user declines. */
export async function prepareEmbeddedWireGuard(): Promise<boolean> {
  if (!native) throw new Error('当前安装包不支持内置 WireGuard VPN');
  useWireGuard.setState({ phase: 'preparing', error: undefined });
  try {
    const granted = await native.prepare();
    if (!granted) useWireGuard.setState({ phase: 'down', active: false, error: '未授予系统 VPN 权限' });
    return granted;
  } catch (error) { setWireGuardError(error); throw error; }
}

export async function connectEmbeddedWireGuard(configText: string): Promise<NativeState> {
  if (!native) throw new Error('当前安装包不支持内置 WireGuard VPN');
  useWireGuard.setState({ phase: 'connecting', active: false, error: undefined });
  try {
    const state = await native.connect(configText);
    useWireGuard.setState({ phase: 'up', active: true, error: undefined });
    return state;
  } catch (error) { setWireGuardError(error); throw error; }
}

export async function disconnectEmbeddedWireGuard(): Promise<void> {
  if (!native) return;
  try {
    await native.disconnect();
    useWireGuard.setState({ phase: 'down', active: false, error: undefined });
  } catch (error) { setWireGuardError(error); }
}

/** Try to bring back a saved tunnel on app launch without showing a consent dialog. */
export async function restoreEmbeddedWireGuard(hostId: string | undefined): Promise<WireGuardProfile | null> {
  if (!native || !hostId) return null;
  const [profile, keys] = await Promise.all([loadWireGuardProfile(hostId), loadWireGuardKeyPair(hostId)]);
  if (!profile || !keys) return null;
  try {
    const configText = buildWireGuardConfigText(keys.privateKey, profile.peer);
    const state = await native.connect(configText);
    if (state.status !== 'up') return null;
    useWireGuard.setState({ phase: 'up', active: true, error: undefined, profile });
    return profile;
  } catch { return null; }
}
