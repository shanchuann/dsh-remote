import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useResolveClassNames } from 'uniwind';

import { AppButton } from '../components/common/app-button';
import { ChevronLeftIcon, RefreshIcon } from '../components/common/icons';
import { ScreenFrame, ScreenTitle } from '../components/common/screen';
import { describeError } from '../lib/errors';
import { getActiveToken, useRemoteStore } from '../lib/store';
import type { ScreenInfo } from '../lib/types';

/** Live view of the Host computer's monitors, entered by swiping left on Projects. */
export default function RemoteDisplayScreen() {
  const connection = useRemoteStore((state) => state.connection);
  const host = useRemoteStore((state) => state.host);
  const actions = useRemoteStore((state) => state.actions);
  const supported = host?.capabilities?.screens === true;
  const connected = connection.status === 'connected' && Boolean(connection.baseUrl);
  const { color: foregroundColor } = useResolveClassNames('text-foreground');
  const { color: mutedColor } = useResolveClassNames('text-muted');
  const { color: primaryColor } = useResolveClassNames('text-primary');
  const foreground = typeof foregroundColor === 'string' ? foregroundColor : undefined;
  const muted = typeof mutedColor === 'string' ? mutedColor : undefined;
  const primary = typeof primaryColor === 'string' ? primaryColor : undefined;
  const [screens, setScreens] = useState<ScreenInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | undefined>();
  const [frameStamp, setFrameStamp] = useState(() => Date.now());
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [frameError, setFrameError] = useState(false);

  const loadScreens = useCallback(async () => {
    if (!supported || !connected) return;
    try {
      const next = await actions.loadScreens();
      setScreens(next);
      setSelectedId((current) => current && next.some((item) => item.id === current)
        ? current
        : (next.find((item) => item.primary) ?? next[0])?.id);
      setError(undefined);
      setPhase('ready');
    } catch (cause) {
      setPhase('error');
      setError(describeError(cause));
    }
  }, [actions, connected, supported]);

  useFocusEffect(useCallback(() => {
    void loadScreens();
  }, [loadScreens]));

  useFocusEffect(useCallback(() => {
    if (!connected || phase !== 'ready' || selectedId === undefined) return;
    const timer = setInterval(() => setFrameStamp(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [connected, phase, selectedId]));

  const selectedIndex = screens.findIndex((item) => item.id === selectedId);
  const selected = selectedIndex >= 0 ? screens[selectedIndex] : undefined;
  const token = getActiveToken();
  const frameUri = selected !== undefined && connected && token && connection.baseUrl
    ? connection.baseUrl.replace(/\/+$/, '') + '/v1/screens/' + encodeURIComponent(selected.id) + '/frame?frame=' + frameStamp
    : undefined;
  const subtitle = !supported
    ? 'Host 未提供屏幕展示'
    : !connected
      ? '尚未连接 Host'
      : phase === 'loading'
        ? '正在检测显示器…'
        : selected !== undefined
          ? (selected.primary ? '主显示器' : '显示器 ' + (selectedIndex + 1)) + ' · ' + selected.width + ' × ' + selected.height + (screens.length > 1 ? ' · 共 ' + screens.length + ' 个屏幕' : '')
          : '未检测到显示器';

  const chooseScreen = (id: string) => {
    if (id === selectedId) return;
    setSelectedId(id);
    setFrameLoaded(false);
    setFrameError(false);
    setFrameStamp((value) => value + 1);
  };

  const retry = () => {
    setPhase('loading');
    setError(undefined);
    void loadScreens();
  };

  return (
    <ScreenFrame>
      <ScreenTitle
        title="远程屏幕"
        subtitle={subtitle}
        left={(
          <Pressable accessibilityRole="button" accessibilityLabel="返回项目" hitSlop={8} onPress={() => router.back()} className="h-11 w-11 items-center justify-center rounded-full active:bg-surface">
            <ChevronLeftIcon size={24} color={foreground} />
          </Pressable>
        )}
        right={supported && connected ? (
          <Pressable accessibilityRole="button" accessibilityLabel="刷新显示器列表" accessibilityState={{ disabled: phase === 'loading' }} disabled={phase === 'loading'} hitSlop={8} onPress={retry} className="h-11 w-11 items-center justify-center rounded-full active:bg-surface disabled:opacity-40">
            <RefreshIcon size={20} color={muted} />
          </Pressable>
        ) : undefined}
      />

      {supported && connected && screens.length > 1 ? (
        <View className="pb-3">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
            {screens.map((screen, index) => {
              const active = screen.id === selectedId;
              return (
                <Pressable
                  key={screen.id}
                  accessibilityRole="button"
                  accessibilityLabel={(screen.primary ? '主显示器' : '显示器 ' + (index + 1)) + '，' + screen.width + ' × ' + screen.height}
                  accessibilityState={{ selected: active }}
                  onPress={() => chooseScreen(screen.id)}
                  className={'rounded-2xl border px-3 py-2 active:bg-background ' + (active ? 'border-primary bg-primary/10' : 'border-border bg-surface')}
                >
                  <Text className={'text-xs font-medium ' + (active ? 'text-primary' : 'text-foreground')}>
                    {screen.primary ? '主显示器' : '显示器 ' + (index + 1)}
                  </Text>
                  <Text className="mt-0.5 text-[10px] text-muted">{screen.width} × {screen.height}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <View className="mx-4 mb-4 flex-1 overflow-hidden rounded-3xl border border-border-strong bg-black">
        {!supported ? (
          <View className="flex-1 items-center justify-center gap-2 px-8">
            <Text className="text-base font-medium text-white">当前 Host 不支持远程屏幕</Text>
            <Text className="text-center text-xs leading-5 text-muted">请升级 Host 插件后再试</Text>
          </View>
        ) : !connected ? (
          <View className="flex-1 items-center justify-center gap-2 px-8">
            <Text className="text-base font-medium text-white">尚未连接 Host</Text>
            <Text className="text-center text-xs leading-5 text-muted">连接恢复后会自动展示电脑当前屏幕</Text>
          </View>
        ) : phase === 'loading' ? (
          <View className="flex-1 items-center justify-center gap-3">
            <ActivityIndicator color={primary} />
            <Text className="text-xs text-muted">正在检测显示器…</Text>
          </View>
        ) : phase === 'error' ? (
          <View className="flex-1 items-center justify-center gap-3 px-8">
            <Text className="text-center text-sm leading-5 text-white">{error ?? '无法检测电脑显示器'}</Text>
            <AppButton variant="secondary" onPress={retry}>重试</AppButton>
          </View>
        ) : selected === undefined ? (
          <View className="flex-1 items-center justify-center px-8">
            <Text className="text-sm text-muted">未检测到可展示的显示器</Text>
          </View>
        ) : frameUri === undefined ? (
          <View className="flex-1 items-center justify-center px-8">
            <Text className="text-sm text-muted">连接认证已失效，请返回项目页重新连接 Host</Text>
          </View>
        ) : (
          <View className="flex-1">
            <Image
              source={{ uri: frameUri, headers: { Authorization: 'Bearer ' + token } }}
              resizeMode="contain"
              style={{ width: '100%', height: '100%' }}
              onLoad={() => { setFrameLoaded(true); setFrameError(false); }}
              onError={() => { setFrameError(true); setFrameLoaded(false); }}
              accessibilityLabel="电脑屏幕画面"
            />
            {!frameLoaded && !frameError ? (
              <View pointerEvents="none" className="absolute inset-0 items-center justify-center gap-2">
                <ActivityIndicator color="#ffffff" />
                <Text className="text-xs text-white">正在获取屏幕画面…</Text>
              </View>
            ) : null}
            {frameError ? (
              <View pointerEvents="none" className="absolute bottom-3 left-3 right-3 items-center rounded-full bg-black/70 px-3 py-2">
                <Text className="text-[11px] text-white">画面更新失败，正在重试…</Text>
              </View>
            ) : null}
          </View>
        )}
      </View>
    </ScreenFrame>
  );
}
