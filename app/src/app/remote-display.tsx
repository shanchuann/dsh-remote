import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Keyboard,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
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
  ClockIcon,
  CloseIcon,
  KeyboardIcon,
  MonitorIcon,
  ScanIcon,
  SettingsIcon,
  TerminalIcon,
  VoiceIcon,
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
import { loadReminders, setReminder, useReminders } from '../lib/reminders';
import { getActiveToken, useRemoteStore } from '../lib/store';
import { screenPointForTap } from '../lib/screen-input';
import type { Approval, ScreenInfo, ScreenKey } from '../lib/types';
import { cancelVoice, refreshVoice, startVoice, stopVoice, useVoice, voicePermissionPending } from '../lib/voice';

type ControlMode = 'control' | 'scroll' | 'view';
type FrameSlot = 0 | 1;
type MappedPoint = { x: number; y: number; localX: number; localY: number };
type GestureState = {
  startLocalX: number;
  startLocalY: number;
  lastLocalX: number;
  lastLocalY: number;
  startPoint: MappedPoint;
  moved: boolean;
  longPress: boolean;
};
type ScrollGestureState = {
  lastPageY: number;
  point: MappedPoint;
};

const FRAME_INTERVAL_MS = 220;
const FRAME_FALLBACK_MS = 5000;
const DRAG_THRESHOLD_PX = 10;
const LONG_PRESS_MS = 500;
const SCROLL_NOTCH_PAGE_PX = 34;

const MODE_LABEL: Record<ControlMode, string> = { control: '触控', scroll: '滚动', view: '仅查看' };
const MODE_BADGE: Record<ControlMode, string> = { control: '触控中', scroll: '滚动中', view: '仅查看' };
const MODE_TITLE: Record<ControlMode, string> = {
  control: '点按屏幕控制电脑',
  scroll: '上下滑动滚动页面',
  view: '仅查看电脑画面',
};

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

function isQuestionApproval(approval: Approval): boolean {
  const tool = typeof approval.tool === 'string' ? approval.tool.toLowerCase() : '';
  return approval.kind === 'question' || tool.includes('question') || tool.includes('ask_user');
}

/** Live view and remote pointer/keyboard control of the Host computer's monitors. */
export default function RemoteDisplayScreen() {
  const focused = useIsFocused();
  const connection = useRemoteStore((state) => state.connection);
  const host = useRemoteStore((state) => state.host);
  const actions = useRemoteStore((state) => state.actions);
  const approvals = useRemoteStore((state) => state.approvals);
  const sessions = useRemoteStore((state) => state.sessions);
  const voice = useVoice();
  const reminders = useReminders();
  const supported = host?.capabilities?.screens === true;
  const inputSupported = host?.capabilities?.screenInput === true;
  const keyboardSupported = host?.capabilities?.screenKeyboard === true;
  const pointerSupported = host?.capabilities?.screenPointer === true;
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
  const [showHelp, setShowHelp] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [keyboardText, setKeyboardText] = useState('');
  const [keyboardBusy, setKeyboardBusy] = useState(false);
  const [controlError, setControlError] = useState<string | undefined>();
  const [lastAction, setLastAction] = useState<string | undefined>();
  const [refreshing, setRefreshing] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [tap, setTap] = useState<{ x: number; y: number; serial: number } | null>(null);
  const [dragRect, setDragRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [voiceDraft, setVoiceDraft] = useState<string | undefined>();
  const [voiceSlidingCancel, setVoiceSlidingCancel] = useState(false);
  const [voiceSending, setVoiceSending] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderNotice, setReminderNotice] = useState<{ title: string; detail: string; serial: number } | null>(null);
  const hapticsEnabled = true;

  // Frames are double-buffered. Each slot keeps its last URI; only the hidden
  // slot is pointed at the next frame, and the active slot is never cleared.
  // Android's native Image fade is disabled so a reveal is an instant swap,
  // never a transparent-to-opaque flash every frame.
  const [frameSeq, setFrameSeq] = useState(1);
  const [settledSeq, setSettledSeq] = useState(0);
  const [activeSlot, setActiveSlot] = useState<FrameSlot>(0);
  const [slotUris, setSlotUris] = useState<[string | undefined, string | undefined]>([undefined, undefined]);
  const [frameError, setFrameError] = useState(false);
  const previewSize = useRef({ width: 0, height: 0 });
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const gestureRef = useRef<GestureState | null>(null);
  const suppressPressRef = useRef(false);
  const scrollGestureRef = useRef<ScrollGestureState | null>(null);
  const refreshRequested = useRef(false);
  const refreshTargetSeq = useRef(0);
  const voiceTicket = useRef(0);
  const voiceStarting = useRef(false);
  const voiceCancelled = useRef(false);
  const voicePressY = useRef(0);
  const previousAnyRunning = useRef(sessions.some((row) => row.running));
  const previousApprovalIds = useRef(new Set(approvals.map((item) => item.id)));

  const loadScreens = useCallback(async (announce: boolean) => {
    if (!connected) return;
    if (announce) {
      setScanBusy(true);
      setLastAction('正在重新检测显示器…');
    }
    try {
      // Pull fresh capabilities first so a newly updated desktop plugin stops
      // looking like an old read-only Host until the next app launch.
      await actions.refreshHost();
      const next = await actions.loadScreens();
      setScreens(next);
      setSelectedId((current) => (current && next.some((item) => item.id === current)
        ? current
        : (next.find((item) => item.primary) ?? next[0])?.id));
      setError(undefined);
      setPhase('ready');
      if (announce) {
        setLastAction('已检测到 ' + next.length + ' 个显示器');
        if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
      }
    } catch (cause) {
      setPhase('error');
      setError(describeError(cause));
      if (announce) setLastAction(undefined);
    } finally {
      if (announce) setScanBusy(false);
    }
  }, [actions, connected, hapticsEnabled]);

  useFocusEffect(useCallback(() => {
    void loadScreens(false);
    return () => {
      gestureRef.current = null;
      scrollGestureRef.current = null;
      voiceTicket.current += 1;
      cancelVoice();
    };
  }, [loadScreens]));

  const selectedIndex = screens.findIndex((item) => item.id === selectedId);
  const selected = selectedIndex >= 0 ? screens[selectedIndex] : undefined;
  const token = getActiveToken();
  const baseUrl = connected && connection.baseUrl ? connection.baseUrl.replace(/\/+$/, '') : '';
  const frameUri = selected !== undefined && token && baseUrl
    ? baseUrl + '/v1/screens/' + encodeURIComponent(selected.id) + '/frame?seq=' + frameSeq
    : undefined;
  const inputEnabled = connected && selected !== undefined && controlMode !== 'view';
  const hostNeedsUpdate = connected && (!inputSupported || !keyboardSupported || !pointerSupported);
  const voiceRecording = voice.phase === 'recording';
  const voiceRecognizing = voice.phase === 'recognizing';
  const anySessionRunning = sessions.some((row) => row.running);

  const notifyReminder = useCallback((title: string, detail: string) => {
    setReminderNotice((previous) => ({ title, detail, serial: (previous?.serial ?? 0) + 1 }));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, []);

  useEffect(() => {
    void loadReminders();
  }, []);

  useEffect(() => {
    void refreshVoice().catch(() => undefined);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && !voicePermissionPending()) {
        voiceTicket.current += 1;
        cancelVoice();
        setVoiceSlidingCancel(false);
      }
    });
    return () => {
      subscription.remove();
      voiceTicket.current += 1;
      cancelVoice();
    };
  }, []);

  useEffect(() => {
    const wasRunning = previousAnyRunning.current;
    previousAnyRunning.current = anySessionRunning;
    if (wasRunning && !anySessionRunning && reminders.done) {
      notifyReminder('本轮回复完成', '电脑上的本轮任务已经结束。');
    }
  }, [anySessionRunning, notifyReminder, reminders.done]);

  useEffect(() => {
    const previous = previousApprovalIds.current;
    previousApprovalIds.current = new Set(approvals.map((item) => item.id));
    const added = approvals.filter((item) => !previous.has(item.id));
    if (added.length === 0) return;
    const questions = added.filter(isQuestionApproval);
    const confirmations = added.filter((item) => !isQuestionApproval(item));
    if (questions.length > 0 && reminders.question) notifyReminder('需要补充信息', '电脑上的任务正在等你补充信息。');
    if (confirmations.length > 0 && reminders.approval) notifyReminder('需要审批或确认', '电脑上的任务正在等待你的确认。');
  }, [approvals, notifyReminder, reminders.approval, reminders.question]);

  useEffect(() => {
    if (reminderNotice === null) return;
    const timer = setTimeout(() => setReminderNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [reminderNotice]);

  useEffect(() => {
    if (!focused || !connected || phase !== 'ready' || selectedId === undefined || frameUri === undefined) return;
    if (settledSeq === frameSeq) {
      const timer = setTimeout(() => setFrameSeq((value) => value + 1), FRAME_INTERVAL_MS);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      refreshRequested.current = false;
      setRefreshing(false);
      setControlError('画面更新超时，正在重试…');
      setSettledSeq((value) => (value < frameSeq ? frameSeq : value));
    }, FRAME_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [focused, connected, phase, selectedId, frameUri, frameSeq, settledSeq]);

  useEffect(() => {
    if (tap === null) return;
    const timer = setTimeout(() => setTap(null), 650);
    return () => clearTimeout(timer);
  }, [tap]);

  useEffect(() => {
    if (controlError === undefined) return;
    const timer = setTimeout(() => setControlError(undefined), 6500);
    return () => clearTimeout(timer);
  }, [controlError]);

  const pendingSlot: FrameSlot = activeSlot === 0 ? 1 : 0;
  const hasPendingFrame = settledSeq !== frameSeq && frameUri !== undefined;
  const slotUri0 = pendingSlot === 0 && hasPendingFrame ? frameUri : slotUris[0];
  const slotUri1 = pendingSlot === 1 && hasPendingFrame ? frameUri : slotUris[1];
  const activeUri = slotUris[activeSlot];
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
    setSlotUris([undefined, undefined]);
    setFrameError(false);
    setControlError(undefined);
    setLastAction(undefined);
    setTap(null);
    setDragRect(null);
    setVoiceDraft(undefined);
    setRefreshing(false);
    refreshRequested.current = false;
    gestureRef.current = null;
    scrollGestureRef.current = null;
    setFrameSeq((value) => value + 1);
  };

  const retry = () => {
    setPhase('loading');
    setError(undefined);
    void loadScreens(true);
  };

  const handleRefresh = () => {
    if (!connected || refreshing) return;
    setFrameError(false);
    setControlError(undefined);
    setRefreshing(true);
    refreshRequested.current = true;
    refreshTargetSeq.current = frameSeq + 1;
    setLastAction('正在刷新屏幕画面…');
    if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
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
    setSlotUris((previous) => {
      const next: [string | undefined, string | undefined] = [previous[0], previous[1]];
      next[slot] = uri;
      return next;
    });
    setActiveSlot(slot);
    setSettledSeq(frameSeq);
    setFrameError(false);
    if (refreshRequested.current && frameSeq === refreshTargetSeq.current) {
      refreshRequested.current = false;
      setRefreshing(false);
      setLastAction('屏幕画面已刷新');
    }
  };

  const handleFrameFailed = (slot: FrameSlot, uri: string | undefined) => {
    if (uri === undefined || uri !== frameUri || slot !== pendingSlot) return;
    setFrameError(true);
    setSettledSeq(frameSeq);
    if (refreshRequested.current && frameSeq === refreshTargetSeq.current) {
      refreshRequested.current = false;
      setRefreshing(false);
      setControlError('画面刷新失败，正在自动重试…');
    }
  };

  const explainActionError = (cause: unknown, feature: string): string => {
    const detail = describeError(cause);
    if (!connected) return '与电脑的连接已断开，请返回项目页重新连接。';
    if (hostNeedsUpdate) return '电脑端 Host 插件版本较旧（当前 ' + (host?.pluginVersion ?? '未知') + '），请更新插件后重试。' + detail;
    return feature + '失败：' + detail;
  };

  const localPointFromEvent = (event: GestureResponderEvent): { x: number; y: number } | null => {
    const size = previewSize.current;
    if (size.width <= 0 || size.height <= 0) return null;
    const x = Math.max(0, Math.min(size.width, event.nativeEvent.locationX));
    const y = Math.max(0, Math.min(size.height, event.nativeEvent.locationY));
    return { x, y };
  };

  const mapLocalPoint = useCallback((local: { x: number; y: number }): MappedPoint | null => {
    if (!selected) return null;
    const size = previewSize.current;
    const point = screenPointForTap(local.x, local.y, size.width, size.height, selected.width, selected.height);
    return point === null ? null : { ...point, localX: local.x, localY: local.y };
  }, [selected]);

  const clickRemote = async (point: MappedPoint, button: 'left' | 'right') => {
    if (!selected || !connected || controlMode !== 'control') return;
    setControlError(undefined);
    setTap((previous) => ({ x: point.localX, y: point.localY, serial: (previous?.serial ?? 0) + 1 }));
    if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
    try {
      const accepted = await actions.clickScreen(selected.id, point.x, point.y, button);
      if (!accepted) {
        setControlError('Host 未接受这次点击，请检查电脑端 Host 插件');
        return;
      }
      setLastAction((button === 'right' ? '已右键点击 ' : '已点击 ') + monitorLabel(selected, selectedIndex) + ' · ' + point.x + ', ' + point.y);
    } catch (cause) {
      setControlError(explainActionError(cause, button === 'right' ? '右键点击' : '点击'));
    }
  };

  const dragRemote = async (from: MappedPoint, to: MappedPoint) => {
    if (!selected || !connected || controlMode !== 'control') return;
    setControlError(undefined);
    setLastAction('正在拖动鼠标…');
    if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
    try {
      const accepted = await actions.dragScreen(selected.id, from.x, from.y, to.x, to.y, 'left');
      if (!accepted) {
        setControlError('Host 未接受这次拖动');
        return;
      }
      setLastAction('已拖动鼠标 · ' + from.x + ', ' + from.y + ' → ' + to.x + ', ' + to.y);
    } catch (cause) {
      setControlError(explainActionError(cause, '拖动'));
    }
  };

  const scrollRemote = async (point: MappedPoint, deltaY: number) => {
    if (!selected || !connected || controlMode !== 'scroll' || deltaY === 0) return;
    setControlError(undefined);
    try {
      const accepted = await actions.scrollScreen(selected.id, point.x, point.y, deltaY);
      if (!accepted) {
        setControlError('Host 未接受这次滚动');
        return;
      }
      setLastAction('已滚动电脑页面');
    } catch (cause) {
      setControlError(explainActionError(cause, '滚动'));
    }
  };

  const handleControlPressIn = (event: GestureResponderEvent) => {
    suppressPressRef.current = false;
    gestureRef.current = null;
    setDragRect(null);
    const local = localPointFromEvent(event);
    if (!local) return;
    const point = mapLocalPoint(local);
    if (!point) return;
    gestureRef.current = {
      startLocalX: local.x,
      startLocalY: local.y,
      lastLocalX: local.x,
      lastLocalY: local.y,
      startPoint: point,
      moved: false,
      longPress: false,
    };
  };

  const handleControlTouchMove = (event: GestureResponderEvent) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.longPress) return;
    const local = localPointFromEvent(event);
    if (!local) return;
    gesture.lastLocalX = local.x;
    gesture.lastLocalY = local.y;
    const dx = local.x - gesture.startLocalX;
    const dy = local.y - gesture.startLocalY;
    if (!gesture.moved) {
      if (Math.sqrt(dx * dx + dy * dy) < DRAG_THRESHOLD_PX) return;
      gesture.moved = true;
      if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
    }
    setDragRect({
      left: Math.min(gesture.startLocalX, local.x),
      top: Math.min(gesture.startLocalY, local.y),
      width: Math.abs(dx),
      height: Math.abs(dy),
    });
  };

  const handleControlLongPress = () => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.moved || gesture.longPress) return;
    gesture.longPress = true;
    suppressPressRef.current = true;
    setDragRect(null);
    void clickRemote(gesture.startPoint, 'right');
  };

  const handleControlPressOut = () => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (gesture.moved && !gesture.longPress) {
      gestureRef.current = null;
      suppressPressRef.current = true;
      setDragRect(null);
      const end = mapLocalPoint({ x: gesture.lastLocalX, y: gesture.lastLocalY });
      if (end) void dragRemote(gesture.startPoint, end);
    } else if (gesture.longPress) {
      gestureRef.current = null;
    }
  };

  const handleControlPress = () => {
    if (suppressPressRef.current) {
      suppressPressRef.current = false;
      return;
    }
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (!gesture || gesture.moved || gesture.longPress) return;
    void clickRemote(gesture.startPoint, 'left');
  };

  const handleScrollPressIn = (event: GestureResponderEvent) => {
    const local = localPointFromEvent(event);
    if (!local) return;
    const point = mapLocalPoint(local);
    if (!point) return;
    scrollGestureRef.current = { lastPageY: event.nativeEvent.pageY, point };
    setControlError(undefined);
  };

  const handleScrollTouchMove = (event: GestureResponderEvent) => {
    const gesture = scrollGestureRef.current;
    if (!gesture) return;
    const local = localPointFromEvent(event);
    const point = local ? mapLocalPoint(local) : null;
    if (point) gesture.point = point;
    const delta = event.nativeEvent.pageY - gesture.lastPageY;
    const notches = Math.trunc(delta / SCROLL_NOTCH_PAGE_PX);
    if (notches === 0) return;
    gesture.lastPageY += notches * SCROLL_NOTCH_PAGE_PX;
    const wheelDelta = Math.max(-1200, Math.min(1200, notches * 120));
    void scrollRemote(gesture.point, wheelDelta);
  };

  const handleScrollPressOut = () => {
    scrollGestureRef.current = null;
  };

  const changeMode = (mode: ControlMode) => {
    setControlMode(mode);
    gestureRef.current = null;
    scrollGestureRef.current = null;
    suppressPressRef.current = false;
    setDragRect(null);
    setTap(null);
    setControlError(undefined);
    if (mode === 'view') {
      Keyboard.dismiss();
      setKeyboardOpen(false);
      setLastAction('仅查看：不会向电脑发送点击或按键');
    } else if (mode === 'scroll') {
      setLastAction('滚动模式：在屏幕上上下滑动');
    } else {
      setLastAction('触控模式：点按左键 · 长按右键 · 拖动');
    }
  };

  const toggleKeyboard = () => {
    if (keyboardOpen) {
      Keyboard.dismiss();
      setKeyboardOpen(false);
      return;
    }
    if (!inputEnabled) {
      setControlError(controlMode === 'view' ? '仅查看模式下不发送输入，请先切换到触控或滚动' : '尚未连接或未选择显示器');
      return;
    }
    setControlError(undefined);
    setKeyboardOpen(true);
    setTimeout(scrollToBottom, 180);
  };

  const submitKeyboardText = async () => {
    const text = keyboardText.trim();
    if (!text || keyboardBusy || !selected || !inputEnabled) return;
    setKeyboardBusy(true);
    setControlError(undefined);
    try {
      const accepted = await actions.typeScreenText(selected.id, text);
      if (!accepted) { setControlError('Host 未接受这次文字输入'); return; }
      setKeyboardText('');
      setLastAction('已向电脑输入文字');
      if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
    } catch (cause) {
      setControlError(explainActionError(cause, '输入文字'));
    } finally {
      setKeyboardBusy(false);
    }
  };

  const pressRemoteKey = async (key: ScreenKey) => {
    if (keyboardBusy || !selected || !inputEnabled) return;
    setKeyboardBusy(true);
    setControlError(undefined);
    try {
      const accepted = await actions.pressScreenKey(selected.id, key);
      if (!accepted) { setControlError('Host 未接受这个按键'); return; }
      const item = REMOTE_KEYS.find((entry) => entry.key === key);
      setLastAction('已发送按键 ' + (item?.label ?? key));
    } catch (cause) {
      setControlError(explainActionError(cause, '发送按键'));
    } finally {
      setKeyboardBusy(false);
    }
  };

  const beginVoiceInput = async () => {
    if (!connected || !selected) {
      setControlError('尚未连接电脑或选择显示器');
      return;
    }
    if (controlMode === 'view') {
      setControlError('仅查看模式下不发送输入，请先切换到触控或滚动');
      return;
    }
    const phaseNow = useVoice.getState().phase;
    if (voiceStarting.current || phaseNow === 'recording' || phaseNow === 'recognizing') return;
    if (!voice.supported) {
      Alert.alert('本地语音输入', '此版本不支持本地语音。');
      return;
    }
    if (!voice.ready) {
      Alert.alert('本地语音输入', '请先在设置页下载并校验语音模型。', [
        { text: '取消', style: 'cancel' },
        { text: '去设置', onPress: () => router.push('/settings') },
      ]);
      return;
    }
    voiceStarting.current = true;
    voiceCancelled.current = false;
    setVoiceSlidingCancel(false);
    setVoiceDraft(undefined);
    setControlError(undefined);
    const ticket = ++voiceTicket.current;
    try {
      await startVoice();
      if (ticket !== voiceTicket.current || voiceCancelled.current) cancelVoice();
    } catch (cause) {
      if (ticket === voiceTicket.current) {
        Alert.alert('无法开始录音', cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      voiceStarting.current = false;
    }
  };

  const finishVoiceInput = async () => {
    if (voiceStarting.current) {
      voiceCancelled.current = true;
      voiceTicket.current += 1;
      setVoiceSlidingCancel(false);
      return;
    }
    if (voiceCancelled.current) {
      voiceCancelled.current = false;
      voiceTicket.current += 1;
      cancelVoice();
      setVoiceSlidingCancel(false);
      return;
    }
    if (useVoice.getState().phase !== 'recording') return;
    const ticket = ++voiceTicket.current;
    try {
      const text = await stopVoice();
      if (ticket !== voiceTicket.current) return;
      if (text.trim()) {
        setVoiceDraft(text.trim());
        setLastAction('语音已转文字，确认后发送');
      } else {
        setControlError('没有识别到语音，请靠近麦克风重试');
      }
    } catch (cause) {
      if (ticket === voiceTicket.current) {
        setControlError('语音识别失败：' + (cause instanceof Error ? cause.message : String(cause)));
      }
    } finally {
      voiceCancelled.current = false;
      setVoiceSlidingCancel(false);
    }
  };

  const handleVoicePressIn = (event: GestureResponderEvent) => {
    voicePressY.current = event.nativeEvent.pageY;
    voiceCancelled.current = false;
    setVoiceSlidingCancel(false);
    void beginVoiceInput();
  };

  const handleVoiceTouchMove = (event: GestureResponderEvent) => {
    if (!voiceStarting.current && useVoice.getState().phase !== 'recording') return;
    const upward = voicePressY.current - event.nativeEvent.pageY;
    if (upward > 56 && !voiceCancelled.current) {
      voiceCancelled.current = true;
      voiceTicket.current += 1;
      cancelVoice();
      setVoiceSlidingCancel(true);
    }
  };

  const handleVoicePressOut = () => {
    void finishVoiceInput();
  };

  const submitVoiceDraft = async () => {
    const text = (voiceDraft ?? '').trim();
    if (!text || voiceSending || !selected || !inputEnabled) return;
    setVoiceSending(true);
    setControlError(undefined);
    try {
      const accepted = await actions.typeScreenText(selected.id, text);
      if (!accepted) { setControlError('Host 未接受语音文字'); return; }
      setVoiceDraft(undefined);
      setLastAction('已向电脑输入语音文字');
      if (hapticsEnabled) void Haptics.selectionAsync().catch(() => undefined);
    } catch (cause) {
      setControlError(explainActionError(cause, '输入语音文字'));
    } finally {
      setVoiceSending(false);
    }
  };

  const subtitle = !supported
    ? '电脑端 Host 插件不支持远程屏幕'
    : !connected
      ? '尚未连接 Host'
      : phase === 'loading'
        ? '正在检测显示器…'
        : phase === 'error'
          ? error ?? '无法读取显示器'
          : selected !== undefined
            ? monitorLabel(selected, selectedIndex) + ' · ' + selected.width + ' × ' + selected.height + (screens.length > 1 ? ' · 共 ' + screens.length + ' 个' : '')
            : '未检测到显示器';
  const helpText = !supported
    ? '请将电脑端 DSH Remote Host 插件更新到 0.1.21+ 后重新进入。'
    : !connected
      ? '连接恢复后会自动刷新画面和 Host 能力。'
      : controlMode === 'view'
        ? '仅查看画面，不发送点击或按键；在左上模式菜单切回「触控」。'
        : controlMode === 'scroll'
          ? '在预览画面上上下滑动，滚动电脑当前窗口。'
          : '点按发送左键，长按发送右键，按住拖动可拖拽窗口或选择文字。';
  const showLiveFrame = connected && (phase === 'ready' || phase === 'loading') && selected !== undefined && frameUri !== undefined;
  const aspectRatio = selected ? selected.width / selected.height : 16 / 9;
  const modeHint = controlMode === 'control'
    ? '点按左键 · 长按右键 · 拖动'
    : controlMode === 'scroll'
      ? '上下滑动滚动页面'
      : undefined;
  const voiceButtonLabel = voiceRecognizing
    ? '正在识别…'
    : voiceRecording
      ? (voiceSlidingCancel ? '松开取消' : '松开发送')
      : '按住说话';

  return (
    <ScreenFrame>
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 12 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-center justify-between gap-2 px-4 pb-2 pt-2">
          <Text numberOfLines={1} className="shrink text-[24px] font-semibold text-foreground">远程控制</Text>
          <View className="flex-row items-center gap-0.5">
            <Button size="icon" variant="ghost" icon={ClockIcon} accessibilityLabel={refreshing ? '正在刷新画面' : '刷新屏幕画面'} disabled={refreshing || !connected} className="h-11 w-11 rounded-full" onPress={handleRefresh} />
            <Button size="icon" variant="ghost" icon={ScanIcon} accessibilityLabel="重新检测显示器" disabled={scanBusy || !connected} className="h-11 w-11 rounded-full" onPress={retry} />
            <Button size="icon" variant="ghost" icon={SettingsIcon} accessibilityLabel="打开设置" className="h-11 w-11 rounded-full" onPress={() => router.push('/settings')} />
          </View>
        </View>

        <View className="flex-row items-center justify-between gap-3 px-4 pb-3">
          <Menu>
            <MenuTrigger accessibilityLabel="选择操作模式">
              <View className="flex-row items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2">
                <TerminalIcon size={16} color={foreground} />
                <Text className="text-[13px] font-medium text-foreground">{MODE_LABEL[controlMode]}</Text>
                <ChevronDownIcon size={14} color={muted} />
              </View>
            </MenuTrigger>
            <MenuContent align="start" width={244}>
              <MenuRadioGroup value={controlMode} onValueChange={(value) => changeMode(value as ControlMode)}>
                <MenuRadioItem value="control" description="点按左键 · 长按右键 · 拖动">触控</MenuRadioItem>
                <MenuRadioItem value="scroll" description="上下滑动滚动电脑页面">滚动</MenuRadioItem>
                <MenuRadioItem value="view" description="只看画面，不发送操作">仅查看</MenuRadioItem>
              </MenuRadioGroup>
              <MenuSeparator />
              <MenuItem onSelect={() => setShowHelp((value) => !value)}>{showHelp ? '隐藏操作说明' : '操作说明'}</MenuItem>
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
                    <MenuRadioItem key={screen.id} value={screen.id} description={screen.width + ' × ' + screen.height}>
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
              <Text className="text-base font-medium text-white">电脑端 Host 插件不支持远程屏幕</Text>
              <Text className="text-center text-xs leading-5 text-white/70">请更新电脑端插件，或在电脑上重新配对</Text>
            </View>
          ) : !connected ? (
            <View className="flex-1 items-center justify-center gap-2 px-8">
              <Text className="text-base font-medium text-white">尚未连接电脑</Text>
              <Text className="text-center text-xs leading-5 text-white/70">连接恢复后会自动恢复实时画面</Text>
            </View>
          ) : phase === 'error' && activeUri === undefined ? (
            <View className="flex-1 items-center justify-center gap-3 px-8">
              <Text className="text-center text-sm leading-5 text-white">{error ?? '无法检测电脑显示器'}</Text>
              <AppButton variant="secondary" onPress={retry}>重试</AppButton>
            </View>
          ) : phase === 'ready' && selected === undefined ? (
            <View className="flex-1 items-center justify-center px-8">
              <Text className="text-sm text-white/70">未检测到可展示的显示器</Text>
            </View>
          ) : frameUri === undefined ? (
            <View className="flex-1 items-center justify-center px-8">
              <Text className="text-center text-sm leading-5 text-white/70">连接认证已失效，请返回项目页重新连接电脑</Text>
            </View>
          ) : (
            <View className="flex-1" onLayout={handlePreviewLayout}>
              {showLiveFrame ? (
                <>
                  <Image source={source0} resizeMode="contain" fadeDuration={0} pointerEvents="none" accessible={false} style={{ position: 'absolute', width: '100%', height: '100%', opacity: activeSlot === 0 ? 1 : 0 }} onLoad={() => handleFrameLoaded(0, slotUri0)} onError={() => handleFrameFailed(0, slotUri0)} />
                  <Image source={source1} resizeMode="contain" fadeDuration={0} pointerEvents="none" accessible={false} style={{ position: 'absolute', width: '100%', height: '100%', opacity: activeSlot === 1 ? 1 : 0 }} onLoad={() => handleFrameLoaded(1, slotUri1)} onError={() => handleFrameFailed(1, slotUri1)} />
                </>
              ) : null}
              {activeUri === undefined && !frameError && phase !== 'error' ? (
                <View pointerEvents="none" className="absolute inset-0 items-center justify-center gap-2">
                  <ActivityIndicator color="#ffffff" />
                  <Text className="text-xs text-white/80">正在获取屏幕画面…</Text>
                </View>
              ) : null}
              {phase === 'loading' && activeUri !== undefined ? (
                <View pointerEvents="none" className="absolute right-2 top-2 flex-row items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1.5">
                  <ActivityIndicator size="small" color="#ffffff" />
                  <Text className="text-[11px] text-white">刷新中</Text>
                </View>
              ) : null}
              {frameError && activeUri === undefined ? (
                <View pointerEvents="none" className="absolute inset-0 items-center justify-center px-6">
                  <Text className="text-center text-xs text-white/80">无法获取屏幕画面，正在自动重试…</Text>
                </View>
              ) : null}
              {frameError && activeUri !== undefined ? (
                <View pointerEvents="none" className="absolute left-3 right-3 top-3 items-center rounded-full bg-black/70 px-3 py-1.5">
                  <Text className="text-[11px] text-white">画面更新失败，正在自动重试…</Text>
                </View>
              ) : null}
              {dragRect !== null ? (
                <View pointerEvents="none" className="absolute rounded-lg border-2 border-primary bg-primary/15" style={{ left: dragRect.left, top: dragRect.top, width: dragRect.width, height: dragRect.height }} />
              ) : null}
              {tap !== null ? (
                <View pointerEvents="none" className="absolute items-center justify-center rounded-full border-2 border-primary bg-primary/20" style={{ left: tap.x - 15, top: tap.y - 15, width: 30, height: 30 }} />
              ) : null}
              {modeHint && activeUri !== undefined ? (
                <View pointerEvents="none" className="absolute bottom-2 left-0 right-0 items-center">
                  <View className="rounded-full bg-black/65 px-3 py-1">
                    <Text className="text-[10px] text-white">{modeHint}</Text>
                  </View>
                </View>
              ) : null}
              {controlMode === 'scroll' ? (
                <Pressable
                  accessibilityRole="adjustable"
                  accessibilityLabel="滚动电脑页面"
                  accessibilityHint="上下滑动按滚轮滚动电脑页面"
                  style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
                  onPressIn={handleScrollPressIn}
                  onTouchMove={handleScrollTouchMove}
                  onPressOut={handleScrollPressOut}
                />
              ) : controlMode === 'control' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="远程电脑屏幕"
                  accessibilityHint="点按发送左键，长按发送右键，按住拖动可拖拽"
                  delayLongPress={LONG_PRESS_MS}
                  style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
                  onPressIn={handleControlPressIn}
                  onTouchMove={handleControlTouchMove}
                  onLongPress={handleControlLongPress}
                  onPressOut={handleControlPressOut}
                  onPress={handleControlPress}
                />
              ) : null}
            </View>
          )}
        </View>

        <View className="mx-4 mt-2 min-h-[18px] justify-center">
          {controlError !== undefined ? (
            <View className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2">
              <Text className="text-xs leading-5 text-destructive">{controlError}</Text>
            </View>
          ) : lastAction !== undefined ? (
            <Text className="text-xs leading-5 text-muted" numberOfLines={2}>{lastAction}</Text>
          ) : null}
        </View>

        <View className="mx-4 mt-2 flex-row items-center gap-2">
          <Button
            size="sm"
            variant={keyboardOpen ? 'primary' : 'secondary'}
            startIcon={KeyboardIcon}
            onPress={toggleKeyboard}
            accessibilityLabel={keyboardOpen ? '收起手机输入法' : '打开手机输入法'}
            className="flex-1 justify-center"
          >
            手机输入法
          </Button>
          <Button
            size="sm"
            variant="secondary"
            startIcon={BellIcon}
            onPress={() => setReminderOpen(true)}
            accessibilityLabel="需要我时提醒设置"
            className="flex-1 justify-center"
          >
            提醒设置
          </Button>
          <Button
            size="sm"
            variant="secondary"
            startIcon={ClockIcon}
            disabled={refreshing || !connected}
            onPress={handleRefresh}
            accessibilityLabel="刷新屏幕画面"
            className="flex-1 justify-center"
          >
            {refreshing ? '刷新中…' : '刷新画面'}
          </Button>
        </View>

        {keyboardOpen ? (
          <View className="mx-4 mb-3 mt-3 rounded-[28px] border border-border bg-surface">
            <View className="p-4">
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-row items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5">
                  <KeyboardIcon size={16} color={muted} />
                  <Text className="text-xs font-medium text-foreground">手机输入法</Text>
                </View>
                <Button size="icon" variant="ghost" icon={CloseIcon} accessibilityLabel="收起手机输入法" className="h-9 w-9 rounded-full" onPress={() => { Keyboard.dismiss(); setKeyboardOpen(false); }} />
              </View>
              <Text className="mt-3 text-xs leading-5 text-muted">先点按屏幕让电脑窗口获得焦点，再输入文字或点击按键发送到电脑。</Text>
              <View className="mt-3 flex-row items-center gap-2">
                <TextInput
                  value={keyboardText}
                  onChangeText={setKeyboardText}
                  editable={inputEnabled && !keyboardBusy}
                  placeholder={inputEnabled ? '输入要发送到电脑的文字' : '仅查看模式下不发送输入'}
                  placeholderTextColor={muted}
                  returnKeyType="send"
                  onSubmitEditing={() => void submitKeyboardText()}
                  onFocus={scrollToBottom}
                  accessibilityLabel="要发送到电脑的文字"
                  className="min-h-12 flex-1 rounded-full border border-border-strong bg-background px-4 text-sm text-foreground"
                />
                <Button size="icon" variant="primary" icon={ArrowUpIcon} accessibilityLabel="发送文字到电脑" disabled={keyboardBusy || keyboardText.trim().length === 0 || !inputEnabled} onPress={() => void submitKeyboardText()} className="h-11 w-11 rounded-full" />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3" contentContainerStyle={{ gap: 8 }}>
                {REMOTE_KEYS.map((item) => (
                  <Button key={item.key} size="sm" variant="secondary" disabled={keyboardBusy || !inputEnabled} onPress={() => void pressRemoteKey(item.key)} accessibilityLabel={'发送按键 ' + item.label} className="min-h-9 rounded-full px-3">
                    {item.label}
                  </Button>
                ))}
              </ScrollView>
            </View>
          </View>
        ) : (
          <View className="mx-4 mb-3 mt-3 rounded-[28px] border border-border bg-surface">
            <View className="p-4">
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <Text className="text-[21px] font-semibold leading-7 text-foreground">{MODE_TITLE[controlMode]}</Text>
                  <Text className="mt-1 text-xs leading-5 text-muted">{subtitle}</Text>
                </View>
                <View className={'rounded-full border px-3 py-1 ' + (controlMode === 'view' ? 'border-border bg-background' : 'border-primary/30 bg-primary/10')}>
                  <Text className={'text-[11px] font-medium ' + (controlMode === 'view' ? 'text-muted' : 'text-primary')}>{MODE_BADGE[controlMode]}</Text>
                </View>
              </View>
              <Text className="mt-3 text-[13px] leading-5 text-muted">{helpText}</Text>
              {showHelp ? (
                <View className="mt-3 gap-1 rounded-2xl border border-border bg-background px-3 py-3">
                  <Text className="text-xs leading-5 text-foreground">· 触控：点按左键，长按右键，按住拖动可拖拽窗口或选择文字</Text>
                  <Text className="text-xs leading-5 text-foreground">· 滚动：切换到「滚动」后在画面上上下滑动滚轮</Text>
                  <Text className="text-xs leading-5 text-foreground">· 键盘/语音：先点按屏幕让电脑窗口获得焦点，再输入文字或按键</Text>
                  <Text className="text-xs leading-5 text-foreground">· 仅查看：只接收画面，不发送任何输入</Text>
                </View>
              ) : null}
              {hostNeedsUpdate ? (
                <View className="mt-3 rounded-2xl border border-border bg-background px-3 py-2.5">
                  <Text className="text-[11px] leading-5 text-muted">电脑端 Host 插件版本较旧（当前 {host?.pluginVersion ?? '未知'}）。新版触控、拖动、滚动与语音文字需要更新电脑端 DSH Remote Host 插件；按钮仍会尝试发送并显示错误。</Text>
                </View>
              ) : null}

              <View className="mt-4">
                {voiceDraft !== undefined ? (
                  <View className="mb-3 rounded-2xl border border-border bg-background px-3 py-3">
                    <TextInput
                      multiline
                      value={voiceDraft}
                      onChangeText={setVoiceDraft}
                      editable={!voiceSending}
                      accessibilityLabel="核对语音转写文字，可修改后发送"
                      className="max-h-28 p-0 text-sm leading-5 text-foreground"
                    />
                    <View className="mt-2 flex-row items-center justify-between gap-2">
                      <Text className="text-[11px] text-muted">核对后点箭头发送到电脑</Text>
                      <View className="flex-row items-center gap-2">
                        <Button size="icon" variant="ghost" icon={CloseIcon} accessibilityLabel="放弃语音文字" disabled={voiceSending} onPress={() => setVoiceDraft(undefined)} className="h-9 w-9 rounded-full" />
                        <Button size="icon" variant="primary" icon={ArrowUpIcon} accessibilityLabel="发送语音文字到电脑" disabled={voiceSending || voiceDraft.trim().length === 0 || !inputEnabled} onPress={() => void submitVoiceDraft()} className="h-10 w-10 rounded-full" />
                      </View>
                    </View>
                  </View>
                ) : null}
                <Button
                  variant="primary"
                  size="lg"
                  startIcon={VoiceIcon}
                  disabled={!inputEnabled || voiceRecognizing || voiceSending}
                  onPressIn={handleVoicePressIn}
                  onPressOut={handleVoicePressOut}
                  onTouchMove={handleVoiceTouchMove}
                  accessibilityLabel="按住说话，松手后核对发送到电脑，上滑取消"
                  className="w-full justify-center"
                >
                  {voiceButtonLabel}
                </Button>
                <Text className="mt-2 text-center text-[11px] leading-4 text-muted">
                  {!connected
                    ? '连接电脑后可使用语音输入'
                    : controlMode === 'view'
                      ? '仅查看模式下不发送语音文字'
                      : voiceSlidingCancel
                        ? '松手即取消本次录音'
                        : '先点按屏幕聚焦电脑窗口；按住说话，松手核对，上滑取消'}
                </Text>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {reminderNotice !== null ? (
        <View pointerEvents="none" className="absolute left-4 right-4 top-4 flex-row items-start gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
          <BellIcon size={18} color={primary} />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-semibold text-foreground">{reminderNotice.title}</Text>
            <Text className="mt-0.5 text-xs leading-5 text-muted">{reminderNotice.detail}</Text>
          </View>
        </View>
      ) : null}

      {reminderOpen ? (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <Pressable accessibilityRole="button" accessibilityLabel="关闭提醒设置" onPress={() => setReminderOpen(false)} style={StyleSheet.absoluteFill} className="bg-black/30" />
          <View className="absolute bottom-0 left-0 right-0 px-3 pb-2">
            <View className="rounded-[30px] border border-border bg-surface px-4 pb-4 pt-3">
              <View className="h-1.5 w-10 self-center rounded-full bg-border" />
              <Text className="mt-5 text-[26px] font-bold leading-8 text-foreground">需要我时提醒</Text>
              <Text className="mt-2 text-xs leading-5 text-muted">选择需要提醒你的时刻。提醒在远程控制页前台显示并触感提示。</Text>
              <View className="mt-4 overflow-hidden rounded-2xl bg-background">
                <ReminderRow label="本轮回复完成" description="电脑上的任务结束时提醒" value={reminders.done} onChange={(value) => setReminder('done', value)} />
                <View className="ml-4 h-px bg-border" />
                <ReminderRow label="需要审批或确认" description="电脑上的任务等待确认时提醒" value={reminders.approval} onChange={(value) => setReminder('approval', value)} />
                <View className="ml-4 h-px bg-border" />
                <ReminderRow label="需要补充信息" description="Host 上报补充信息请求时提醒" value={reminders.question} onChange={(value) => setReminder('question', value)} />
              </View>
              <Button variant="secondary" size="md" onPress={() => setReminderOpen(false)} className="mt-4 w-full justify-center">完成</Button>
            </View>
          </View>
        </View>
      ) : null}
    </ScreenFrame>
  );
}

function ReminderRow({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View className="flex-row items-center justify-between gap-3 px-4 py-3.5">
      <View className="min-w-0 flex-1">
        <Text className="text-[15px] text-foreground">{label}</Text>
        <Text className="mt-0.5 text-[11px] leading-4 text-muted">{description}</Text>
      </View>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value }}
        hitSlop={8}
        onPress={() => onChange(!value)}
        className={'h-7 w-12 justify-center rounded-full border px-0.5 ' + (value ? 'border-primary bg-primary' : 'border-border bg-muted/30')}
      >
        <View className={'h-6 w-6 rounded-full bg-background ' + (value ? 'self-end' : 'self-start')} />
      </Pressable>
    </View>
  );
}
