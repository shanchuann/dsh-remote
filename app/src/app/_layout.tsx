import '../../global.css';

/**
 * Root layout: gesture handler + safe area + the expo-router stack.
 *
 * The chat route (session/[id]) is owned by app-chat; it draws its own header,
 * so the stack header is hidden globally. Colors come from the uniwind theme
 * tokens (src/styles/theme.css) so light and dark both work.
 */

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useResolveClassNames, useUniwind } from 'uniwind';

import { useRemoteStore } from '../lib/store';
import { voicePermissionPending } from '../lib/voice';
import { useWireGuard } from '../lib/wireguard';

export default function RootLayout() {
  const { theme } = useUniwind();
  const { backgroundColor } = useResolveClassNames('bg-background');
  const background = typeof backgroundColor === 'string' ? backgroundColor : '#0e0f13';

  // Re-validate the link and re-open the active session when coming back from
  // the background (protocol 6.3).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      // The microphone permission activity briefly pauses Android. Reopening
      // the session here would unmount the composer just as recording starts.
      if (state === 'active' && !voicePermissionPending()) void useRemoteStore.getState().actions.resume();
    });
    return () => subscription.remove();
  }, []);

  // Network handoffs can leave the live client on the old LAN URL even while
  // the embedded VPN is up. Reconcile once the tunnel becomes usable, when the
  // app returns to the foreground, and while disconnected.
  useEffect(() => {
    let disposed = false;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    let reconciling = false;
    const reconcile = async () => {
      if (disposed || reconciling || AppState.currentState !== 'active') return;
      const wireguard = useWireGuard.getState();
      if (!wireguard.active || !wireguard.profile) return;
      const { actions, connection } = useRemoteStore.getState();
      if (connection.needsPairing) return;
      reconciling = true;
      try {
        if (connection.baseUrl === wireguard.profile.vpnBaseUrl) {
          // The tunnel is the right route but the stream may still be waiting on
          // a stale network socket; force a fresh SSE handshake.
          if (connection.status !== 'connected') await actions.resume();
        } else {
          await actions.reconcileVpnRoute();
        }
      } finally { reconciling = false; }
    };
    const schedule = () => {
      if (disposed || scheduled !== undefined) return;
      scheduled = setTimeout(() => {
        scheduled = undefined;
        void reconcile();
      }, 900);
    };
    const offWireGuard = useWireGuard.subscribe((state, previous) => {
      if ((state.active !== previous.active || state.profile !== previous.profile)
        && useRemoteStore.getState().connection.status !== 'connected') schedule();
    });
    const offAppState = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule();
    });
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const wireguard = useWireGuard.getState();
      if (!wireguard.active || !wireguard.profile) return;
      if (useRemoteStore.getState().connection.status !== 'connected') schedule();
    }, 4000);
    return () => {
      disposed = true;
      if (scheduled !== undefined) clearTimeout(scheduled);
      clearInterval(timer);
      offWireGuard();
      offAppState.remove();
    };
  }, []);

  return (
    <KeyboardProvider>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: background }}>
        <SafeAreaProvider>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ animation: 'fade' }} />
          <Stack.Screen name="sessions" options={{ animation: 'fade' }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="pair" options={{ animation: 'fade' }} />
          <Stack.Screen name="session/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="remote-display" />
        </Stack>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </KeyboardProvider>
  );
}
