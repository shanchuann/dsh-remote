import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useResolveClassNames } from 'uniwind';

import { Button } from '../components/button';
import { AppButton } from '../components/common/app-button';
import {
  ArrowUpIcon,
  BellIcon,
  ChevronDownIcon,
  CloseIcon,
  ClockIcon,
  FolderPlusIcon,
  KeyboardIcon,
  MonitorIcon,
  MousePointerIcon,
  ScanIcon,
  SettingsIcon,
  TerminalIcon,
} from '../components/common/icons';
import { ScreenFrame } from '../components/common/screen';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '../components/menu';
import { describeError } from '../lib/errors';
import { getActiveToken, useRemoteStore } from '../lib/store';
import { screenPointForTap } from '../lib/screen-input';
import type { ScreenInfo, ScreenKey } from '../lib/types';

type ControlMode = 'control' | 'view';
type FrameSlot = 0 | 1;
const REMOTE_KEYS: readonly { key: ScreenKey; label: string }[] = [
  { key: 'tab', label: 'Tab' },
  { key: 'escape', label: 'Esc' },
  { key: 'enter', label: 'Enter' },
  { key: 'backspace', label: '⌫' },
  { key: 'left', label: '←' },
  { key: 'up', label: '↑' },
  { key: 'down', label: '↓' },
  { key: 'right', label: '→' },
];

function monitorLabel(screen: ScreenInfo, index: number): string {
  return screen.primary ? '主显示器' : '显示器 ' + (index + 1);
}

/** Live view and pointer control of the Host computer's monitors, entered by swiping left on Projects. */
export default function RemoteDisplayScreen() {
  const connection = useRemoteStore((state) => state.connection);
  const host = useRemoteStore((state) => state.host);
  const actions = useRemoteStore((state) => state.actions);
  const supported = host?.capabilities?.screens === true;
  const inputSupported = host?.capabilities?.screenInput === true;
  const keyboardSupported = host?.capabilities?.screenKeyboard === true;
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
  const [controlMode, setControlMode] = useState<ControlMode>('control');
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [keyboardText, setKeyboardText] = useState('');
  const [keyboardBusy, setKeyboardBusy] = useState(false);
  const [controlError, setControlError] = useState<string | undefined>();
  const [lastAction, setLastAction] = useState<string | undefined>();
  const [tap, setTap] = useState<{ x: number; y: number; serial: number } | null>(null);

  // Frames are double-buffered: the visible slot is never cleared while the
  // other slot loads the next JPEG, which removes the once-per-second flash.
  const [frameSeq, setFrameSeq] = useState(1);
  const [settledSeq, setSettledSeq] = useState(0);
  const [activeSlot, setActiveSlot] = useState<FrameSlot>(0);
  const [activeUri, setActiveUri] = useState<string | undefined>();
  const [frameError, setFrameError] = useState(false);
  const previewSize = useRef({ width: 0, height: 0 });
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);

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

  const selectedIndex = screens.findIndex((item) => item.id === selectedId);
  const selected = selectedIndex >= 0 ? screens[selectedIndex] : undefined;
  const token = getActiveToken();
  const baseUrl = connected && connection.baseUrl ? connection.baseUrl.replace(/\/+$/, '') : '';
  const frameUri = selected !== undefined && token && baseUrl
    ? baseUrl + '/v1/screens/' + encodeURIComponent(selected.id) + '/frame?seq=' + frameSeq
    : undefined;
  const effectiveMode: ControlMode = inputSupported ? controlMode : 'view';
  const canControl = effectiveMode === 'control' && connected && selected !== undefined && inputSupported;

  useEffect(() => {
    if (!connected || phase !== 'ready' || selectedId === undefined || frameUri === undefined) return;
    if (settledSeq === frameSeq) {
      const timer = setTimeout(() => setFrameSeq((value) => value + 1), 900);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      setSettledSeq((value) => value < frameSeq ? frameSeq : value);
    }, 4000);
    return () => clearTimeout(timer);
  }, [connected, phase, selectedId, frameUri, frameSeq, settledSeq]);

  useEffect(() => {
    if (tap === null) return;
    const timer = setTimeout(() => setTap(null), 650);
    return () => clearTimeout(timer);
  }, [tap]);

  useEffect(() => {
    if (controlError === undefined) return;
    const timer = setTimeout(() => setControlError(undefined), 4500);
    return () => clearTimeout(timer);
  }, [controlError]);

  const pendingSlot: FrameSlot = activeSlot === 0 ? 1 : 0;
  const hasPendingFrame = settledSeq !== frameSeq && frameUri !== undefined;
  const slotUri0 = activeSlot === 0 ? activeUri : (hasPendingFrame ? frameUri : undefined);
  const slotUri1 = activeSlot === 1 ? activeUri : (hasPendingFrame ? frameUri : undefined);
  const authHeaders = useMemo(
    () => (token ? { Authorization: 'Bearer ' + token } : undefined),
    [token],
  );
  const source0 = useMemo(
    () => (slotUri0 ? { uri: slotUri0, headers: authHeaders } : undefined),
    [slotUri0, authHeaders],
  );
  const source1 = useMemo(
    () => (slotUri1 ? { uri: slotUri1, headers: authHeaders } : undefined),
    [slotUri1, authHeaders],
  );

  const chooseScreen = (id: string) => {
    if (id === selectedId || id === '') return;
    setSelectedId(id);
    setActiveSlot(0);
    setActiveUri(undefined);
    setFrameError(false);
    setControlError(undefined);
    setLastAction(undefined);
    setTap(null);
    setFrameSeq((value) => value + 1);
  };

  const retry = () => {
    setPhase('loading');
    setError(undefined);
    void loadScreens();
  };

  const refreshFrame = () => {
    setFrameError(false);
    setControlError(undefined);
    setSettledSeq(0);
    setFrameSeq((value) => value + 1);
  };

  const scrollToBottom = useCallback(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, []);

  const handlePreviewLayout = useCallback((event: LayoutChangeEvent) => {
    previewSize.current = {
      width: event.nativeEvent.layout.width,
      height: event.nativeEvent.layout.height,
    };
  }, []);

  const handleFrameLoaded = (slot: FrameSlot, uri: string | undefined) => {
    if (uri === undefined || uri !== frameUri || slot !== pendingSlot) return;
    setActiveSlot(slot);
    setActiveUri(uri);
    setSettledSeq(frameSeq);
    setFrameError(false);
  };

  const handleFrameFailed = (slot: FrameSlot, uri: string | undefined) => {
    if (uri === undefined || uri !== frameUri || slot !== pendingSlot) return;
    setFrameError(true);
    setSettledSeq(frameSeq);
  };

  const handlePreviewPress = (event: GestureResponderEvent) => {
    if (!selected || !canControl) return;
    const size = previewSize.current;
    const locationX = event.nativeEvent.locationX;
    const locationY = event.nativeEvent.locationY;
    const point = screenPointForTap(locationX, locationY, size.width, size.height, selected.width, selected.height);
    if (point === null) return;
    const x = point.x;
    const y = point.y;
    setTap((previous) => ({ x: locationX, y: locationY, serial: (previous?.serial ?? 0) + 1 }));
    setControlError(undefined);
    if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
    void actions.clickScreen(selected.id, x, y, 'left').then((accepted) => {
      if (!accepted) {
        setControlError('Host 未接受这次点击，请重试');
        return;
      }
      setLastAction('已点击 ' + monitorLabel(selected, selectedIndex) + ' · ' + x + ', ' + y);
    }).catch((cause) => {
      setControlError(describeError(cause));
    });
  };

  const submitKeyboardText = async () => {
    const text = keyboardText.trim();
    if (!text || keyboardBusy || !selected || !keyboardSupported || !connected) return;
    setKeyboardBusy(true);
    setControlError(undefined);
    try {
      const accepted = await actions.typeScreenText(selected.id, text);
      if (!accepted) { setControlError('Host 未接受这次文字输入'); return; }
      setKeyboardText('');
      setLastAction('已向电脑输入文字');
      if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
    } catch (cause) {
      setControlError(describeError(cause));
    } finally {
      setKeyboardBusy(false);
    }
  };

  const pressRemoteKey = async (key: ScreenKey) => {
    if (keyboardBusy || !selected || !keyboardSupported || !connected) return;
    setKeyboardBusy(true);
    setControlError(undefined);
    try {
      const accepted = await actions.pressScreenKey(selected.id, key);
      if (!accepted) { setControlError('Host 未接受这个按键'); return; }
      const item = REMOTE_KEYS.find((entry) => entry.key === key);
      setLastAction('已发送按键 ' + (item?.label ?? key));
    } catch (cause) {
      setControlError(describeError(cause));
    } finally {
      setKeyboardBusy(false);
    }
  };

  const toggleControlMode = () => {
    setControlMode((mode) => mode === 'control' ? 'view' : 'control');
    setControlError(undefined);
  };

  const subtitle = !supported
    ? '当前 Host 不支持远程屏幕'
    : !connected
      ? '尚未连接 Host'
      : phase === 'loading'
        ? '正在检测显示器…'
        : phase === 'error'
          ? error ?? '无法读取显示器'
          : selected !== undefined
            ? monitorLabel(selected, selectedIndex) + ' · ' + selected.width + ' × ' + selected.height + (screens.length > 1 ? ' · 共 ' + screens.length + ' 个屏幕' : '')
            : '未检测到显示器';
  const helpText = !supported
    ? '请升级 Host 插件后再试。'
    : !connected
      ? '连接恢复后会自动刷新当前屏幕。'
      : !inputSupported
        ? '当前 Host 仅支持查看屏幕；升级 Host 插件后即可点按控制。'
        : canControl
          ? '点按上方屏幕即可点击电脑。切换为「仅查看」可避免误触。'
          : '当前为仅查看。在上方选择「触控」即可操作电脑。';
  const showLiveFrame = connected && (phase === 'ready' || phase === 'loading') && selected !== undefined && frameUri !== undefined;
  const aspectRatio = selected ? selected.width / selected.height : 16 / 9;

  return (
    <ScreenFrame>
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 8 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center justify-between gap-2 px-4 pb-3 pt-2">
          <Text numberOfLines={1} className="shrink text-[23px] font-semibold italic tracking-tight text-foreground">DSH Remote</Text>
          <View className="flex-row items-center gap-0.5">
            <Button size="icon" variant="ghost" icon={KeyboardIcon} accessibilityLabel={keyboardSupported ? '打开手机输入法' : '显示操作说明'} className="h-10 w-10 rounded-full" onPress={() => { if (!keyboardSupported) { setShowHelp((value) => !value); return; } setKeyboardOpen((value) => !value); setShowHelp(false); }} />
            <Button size="icon" variant="ghost" icon={ClockIcon} accessibilityLabel="立即刷新屏幕画面" className="h-10 w-10 rounded-full" onPress={refreshFrame} />
            <Button size="icon" variant="ghost" icon={ScanIcon} accessibilityLabel="重新检测显示器" className="h-10 w-10 rounded-full" onPress={retry} />
            <Button size="icon" variant="ghost" icon={SettingsIcon} accessibilityLabel="打开设置" className="h-10 w-10 rounded-full" onPress={() => router.push('/settings')} />
          </View>
        </View>

        <View className="flex-row items-center justify-between gap-3 px-4 pb-3">
          <Menu>
            <MenuTrigger accessibilityLabel="选择触控模式" disabled={!inputSupported}>
              <View className={'flex-row items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 ' + (inputSupported ? '' : 'opacity-50')}>
                <TerminalIcon size={16} color={foreground} />
                <Text className="text-[13px] font-medium text-foreground">{effectiveMode === 'control' ? '触控' : '仅查看'}</Text>
                <ChevronDownIcon size={14} color={muted} />
              </View>
            </MenuTrigger>
            <MenuContent align="start" width={220}>
              <MenuRadioGroup value={effectiveMode} onValueChange={(value) => setControlMode(value as ControlMode)}>
                <MenuRadioItem value="control" description="点按屏幕发送鼠标左键" disabled={!inputSupported}>触控</MenuRadioItem>
                <MenuRadioItem value="view" description="只查看画面，不发送输入">仅查看</MenuRadioItem>
              </MenuRadioGroup>
              <MenuSeparator />
              <MenuItem onSelect={() => setShowHelp((value) => !value)}>操作说明</MenuItem>
            </MenuContent>
          </Menu>

          <View className="min-w-0 flex-1 items-end">
            <Menu>
              <MenuTrigger accessibilityLabel="选择显示器" disabled={!supported || !connected || screens.length === 0}>
                <View className="max-w-full flex-row items-center gap-1.5 rounded-full bg-surface px-3 py-2">
                  <MonitorIcon size={16} color={foreground} />
                  <Text numberOfLines={1} className="max-w-[150px] text-[13px] font-medium text-foreground">
                    {selected ? monitorLabel(selected, selectedIndex) : '显示器'}
                  </Text>
                  <ChevronDownIcon size={14} color={muted} />
                </View>
              </MenuTrigger>
              <MenuContent align="end" width={250}>
                <MenuRadioGroup value={selectedId ?? ''} onValueChange={chooseScreen}>
                  {screens.map((screen, index) => (
                    <MenuRadioItem
                      key={screen.id}
                      value={screen.id}
                      description={screen.width + ' × ' + screen.height}
                    >
                      {monitorLabel(screen, index)}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
                <MenuSeparator />
                <MenuItem onSelect={retry}>刷新显示器</MenuItem>
              </MenuContent>
            </Menu>
          </View>
        </View>

        <View className="mx-4 overflow-hidden rounded-[20px] border border-border-strong bg-black" style={{ aspectRatio }}>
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
          ) : phase === 'error' ? (
            <View className="flex-1 items-center justify-center gap-3 px-8">
              <Text className="text-center text-sm leading-5 text-white">{error ?? '无法检测电脑显示器'}</Text>
              <AppButton variant="secondary" onPress={retry}>重试</AppButton>
            </View>
          ) : phase === 'ready' && selected === undefined ? (
            <View className="flex-1 items-center justify-center px-8">
              <Text className="text-sm text-muted">未检测到可展示的显示器</Text>
            </View>
          ) : frameUri === undefined ? (
            <View className="flex-1 items-center justify-center px-8">
              <Text className="text-sm text-muted">连接认证已失效，请返回项目页重新连接 Host</Text>
            </View>
          ) : (
            <View className="flex-1">
              {showLiveFrame ? (
                <>
                  <Image source={source0} resizeMode="contain" pointerEvents="none" accessible={false} style={{ position: 'absolute', width: '100%', height: '100%', opacity: activeSlot === 0 ? 1 : 0 }} onLoad={() => handleFrameLoaded(0, slotUri0)} onError={() => handleFrameFailed(0, slotUri0)} />
                  <Image source={source1} resizeMode="contain" pointerEvents="none" accessible={false} style={{ position: 'absolute', width: '100%', height: '100%', opacity: activeSlot === 1 ? 1 : 0 }} onLoad={() => handleFrameLoaded(1, slotUri1)} onError={() => handleFrameFailed(1, slotUri1)} />
                </>
              ) : null}
              {activeUri === undefined && !frameError && phase !== 'loading' ? (
                <View pointerEvents="none" className="absolute inset-0 items-center justify-center gap-2">
                  <ActivityIndicator color="#ffffff" />
                  <Text className="text-xs text-white">正在获取屏幕画面…</Text>
                </View>
              ) : null}
              {phase === 'loading' ? (
                <View pointerEvents="none" className="absolute inset-0 items-center justify-center gap-3">
                  <ActivityIndicator color={primary} />
                  <Text className="text-xs text-muted">正在检测显示器…</Text>
                </View>
              ) : null}
              {frameError && activeUri === undefined ? (
                <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
                  <Text className="text-xs text-white">无法获取屏幕画面，正在重试…</Text>
                </View>
              ) : null}
              {frameError && activeUri !== undefined ? (
                <View pointerEvents="none" className="absolute bottom-3 left-3 right-3 items-center rounded-full bg-black/70 px-3 py-2">
                  <Text className="text-[11px] text-white">画面更新失败，正在重试…</Text>
                </View>
              ) : null}
              {canControl ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="电脑屏幕，点按可点击电脑"
                  accessibilityHint="点按屏幕的对应位置会在电脑上发送鼠标左键点击"
                  onLayout={handlePreviewLayout}
                  onPress={handlePreviewPress}
                  style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
                />
              ) : null}
              {tap !== null ? (
                <View pointerEvents="none" className="absolute items-center justify-center rounded-full border-2 border-primary bg-primary/20" style={{ left: tap.x - 15, top: tap.y - 15, width: 30, height: 30 }} />
              ) : null}
            </View>
          )}
        </View>

        <View className="relative h-12 flex-row items-center justify-between px-4">
          <View className="flex-row items-center gap-2">
            <Button size="icon" variant={hapticsEnabled ? 'secondary' : 'ghost'} icon={BellIcon} accessibilityLabel={hapticsEnabled ? '关闭触感反馈' : '开启触感反馈'} className="h-10 w-10 rounded-full" onPress={() => { setHapticsEnabled((value) => !value); if (!hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined); }} />
            <Button size="icon" variant="ghost" icon={FolderPlusIcon} accessibilityLabel="立即刷新屏幕画面" className="h-10 w-10 rounded-full" onPress={refreshFrame} />
          </View>
          <View pointerEvents="none" className="absolute h-1 w-12 rounded-full bg-border" style={{ left: '50%', top: '50%', marginLeft: -24, marginTop: -2 }} />
          <Button size="sm" variant="secondary" endIcon={ChevronDownIcon} onPress={scrollToBottom} accessibilityLabel="回到底部" className="h-9 rounded-full px-3">回到底部</Button>
        </View>

        {keyboardOpen && keyboardSupported ? (
          <View className="mx-4 mb-3 mt-3 min-h-[240px] flex-1 overflow-hidden rounded-[28px] border border-border bg-surface">
            <View className="flex-1 gap-3 p-4">
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-row items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5">
                  <KeyboardIcon size={16} color={muted} />
                  <Text className="text-xs font-medium text-foreground">手机输入法</Text>
                </View>
                <Button size="icon" variant="ghost" icon={CloseIcon} accessibilityLabel="关闭手机输入法" className="h-9 w-9 rounded-full" onPress={() => setKeyboardOpen(false)} />
              </View>
              <Text className="text-xs leading-5 text-muted">点按屏幕可让电脑窗口获得焦点，输入文字后发送到电脑当前光标。</Text>
              <View className="flex-row items-center gap-2">
                <TextInput
                  autoFocus
                  value={keyboardText}
                  onChangeText={setKeyboardText}
                  editable={keyboardSupported && connected && !keyboardBusy}
                  placeholder="输入文字发送到电脑"
                  placeholderTextColor={muted}
                  returnKeyType="send"
                  onSubmitEditing={() => void submitKeyboardText()}
                  onFocus={scrollToBottom}
                  accessibilityLabel="输入要发送到电脑的文字"
                  className="min-h-12 flex-1 rounded-full border border-border-strong bg-background px-4 text-sm text-foreground"
                />
                <Button size="icon" variant="primary" icon={ArrowUpIcon} accessibilityLabel="发送文字到电脑" disabled={keyboardBusy || keyboardText.trim().length === 0 || !connected} onPress={() => void submitKeyboardText()} className="h-11 w-11 rounded-full" />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {REMOTE_KEYS.map((item) => (
                  <Button key={item.key} size="sm" variant="secondary" disabled={keyboardBusy || !connected} onPress={() => void pressRemoteKey(item.key)} className="min-h-9 rounded-full px-3">
                    {item.label}
                  </Button>
                ))}
              </ScrollView>
              {lastAction ? <Text className="text-xs text-muted">{lastAction}</Text> : null}
              {controlError ? <Text className="text-xs leading-5 text-destructive">{controlError}</Text> : null}
              <View className="flex-1" />
              <Text className="text-[11px] text-muted">手机输入法会把文字发送到电脑当前焦点窗口。</Text>
            </View>
          </View>
        ) : (
          <View className="mx-4 mb-3 mt-3 min-h-[240px] flex-1 overflow-hidden rounded-[28px] border border-border bg-surface">
          <View className="flex-1 p-4">
            <View className="flex-row items-start justify-between gap-3">
              <View className="min-w-0 flex-1">
                <Text className="text-[21px] font-semibold leading-7 text-foreground">点按屏幕控制电脑</Text>
                <Text className="mt-1 text-xs leading-5 text-muted">{subtitle}</Text>
              </View>
              <View className={'rounded-full border px-3 py-1 ' + (canControl ? 'border-primary/30 bg-primary/10' : 'border-border bg-background')}>
                <Text className={'text-[11px] font-medium ' + (canControl ? 'text-primary' : 'text-muted')}>{canControl ? '触控中' : '仅查看'}</Text>
              </View>
            </View>
            <Text className="mt-3 text-[13px] leading-5 text-muted">{helpText}</Text>
            {showHelp ? (
              <View className="mt-3 rounded-2xl border border-border bg-background px-3 py-3">
                <Text className="text-xs leading-5 text-foreground">· 点按屏幕：向电脑发送鼠标左键点击</Text>
                <Text className="text-xs leading-5 text-foreground">· 顶部触控菜单可切换「仅查看」避免误触</Text>
                <Text className="text-xs leading-5 text-foreground">· 顶部扫描按钮重新检测多显示器</Text>
              </View>
            ) : null}
            {lastAction ? <Text className="mt-3 text-xs text-muted">{lastAction}</Text> : null}
            {controlError ? <Text className="mt-2 text-xs leading-5 text-destructive">{controlError}</Text> : null}
            <View className="flex-1" />
            <Button
              variant={canControl ? 'secondary' : 'primary'}
              size="lg"
              startIcon={MousePointerIcon}
              disabled={!inputSupported || !connected}
              onPress={toggleControlMode}
              accessibilityLabel={canControl ? '暂停屏幕点击' : '开启屏幕点击'}
              className="w-full justify-center"
            >
              {!inputSupported ? '升级 Host 后可点击控制' : canControl ? '暂停屏幕点击' : '开启屏幕点击'}
            </Button>
          </View>
        </View>
        )}
      </ScrollView>
    </ScreenFrame>
  );
}
