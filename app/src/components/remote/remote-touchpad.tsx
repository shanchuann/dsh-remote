import { useCallback, useRef } from 'react';
import { type GestureResponderEvent, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { MousePointerIcon } from '../common/icons';
import { PixelWhale } from './pixel-whale';
import { SPRING_PRESS } from '../../styles/motion';

type Props = {
  disabled: boolean;
  onMove: (dx: number, dy: number) => Promise<void> | void;
  onClick: (button: 'left' | 'right') => Promise<void> | void;
  onWheel: (deltaY: number, deltaX?: number) => Promise<void> | void;
  onActivity: () => void;
  whalePlaySignal: number;
  tintColor?: string;
};

type TouchPoint = { pageX: number; pageY: number };
type TouchGesture = {
  mode: 'move' | 'scroll';
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
  ignored: boolean;
  maxTouches: number;
  scrollAccum: number;
};

const TAP_SLOP = 5;
const SCROLL_NOTCH_PX = 16;
const MOVE_GAIN = 1.45;

function center(touches: readonly TouchPoint[]): { x: number; y: number } {
  let x = 0; let y = 0;
  for (const touch of touches) { x += touch.pageX; y += touch.pageY; }
  const count = Math.max(1, touches.length);
  return { x: x / count, y: y / count };
}

/**
 * Touchpad shown beneath the remote keyboard. One finger moves the Host
 * pointer (a tap clicks), two fingers scroll; gestures run over a faint
 * copy of the DSH pixel whale.
 */
export function RemoteTouchpad({ disabled, onMove, onClick, onWheel, onActivity, whalePlaySignal, tintColor }: Props) {
  const gesture = useRef<TouchGesture | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef({ dx: 0, dy: 0 });
  const moveQueued = useRef(false);
  const moveInFlight = useRef(false);
  const touchOrigin = useRef({ x: 0, y: 0 });
  const glowX = useSharedValue(-100);
  const glowY = useSharedValue(-100);
  const glowOpacity = useSharedValue(0);
  const glowScale = useSharedValue(1);
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
    transform: [{ translateX: glowX.value - 18 }, { translateY: glowY.value - 18 }, { scale: glowScale.value }],
  }), [glowOpacity, glowScale, glowX, glowY]);

  const scheduleMove = useCallback(() => {
    if (moveQueued.current) return;
    const dx = Math.trunc(pending.current.dx);
    const dy = Math.trunc(pending.current.dy);
    if (dx === 0 && dy === 0) return;
    pending.current.dx -= dx;
    pending.current.dy -= dy;
    moveQueued.current = true;
    queue.current = queue.current.then(async () => {
      moveQueued.current = false;
      if (moveInFlight.current) return;
      moveInFlight.current = true;
      try { await onMove(dx, dy); }
      finally { moveInFlight.current = false; }
    }).catch(() => undefined).then(() => {
      if (Math.abs(pending.current.dx) >= 1 || Math.abs(pending.current.dy) >= 1) scheduleMove();
    });
  }, [onMove]);

  const enqueueClick = (button: 'left' | 'right') => {
    if (Math.abs(pending.current.dx) >= 0.5 || Math.abs(pending.current.dy) >= 0.5) scheduleMove();
    queue.current = queue.current.then(() => onClick(button)).catch(() => undefined);
  };

  const enqueueWheel = (deltaY: number) => {
    if (deltaY === 0) return;
    queue.current = queue.current.then(() => onWheel(deltaY, 0)).catch(() => undefined);
  };

  const start = (event: GestureResponderEvent) => {
    if (disabled) return;
    const touches = event.nativeEvent.touches as unknown as TouchPoint[];
    if (!touches || touches.length === 0) return;
    const point = center(touches);
    const ne = event.nativeEvent;
    touchOrigin.current = { x: ne.pageX - ne.locationX, y: ne.pageY - ne.locationY };
    glowX.value = ne.locationX;
    glowY.value = ne.locationY;
    glowOpacity.value = withTiming(1, { duration: 80 });
    glowScale.value = 0.72;
    glowScale.value = withSpring(1, SPRING_PRESS);
    gesture.current = {
      mode: touches.length >= 2 ? 'scroll' : 'move',
      startX: point.x,
      startY: point.y,
      lastX: point.x,
      lastY: point.y,
      moved: false,
      ignored: false,
      maxTouches: touches.length,
      scrollAccum: 0,
    };
    onActivity();
  };

  const enterScroll = (touches: readonly TouchPoint[]) => {
    const current = gesture.current;
    if (!current) return;
    const point = center(touches);
    current.mode = 'scroll';
    current.lastX = point.x;
    current.lastY = point.y;
    current.scrollAccum = 0;
    current.maxTouches = Math.max(current.maxTouches, touches.length);
  };

  const move = (event: GestureResponderEvent) => {
    const current = gesture.current;
    if (!current || current.ignored) return;
    const touches = event.nativeEvent.touches as unknown as TouchPoint[];
    if (!touches || touches.length === 0) return;
    if (touches.length >= 2) {
      if (current.mode !== 'scroll') enterScroll(touches);
      const point = center(touches);
      glowX.value = point.x - touchOrigin.current.x;
      glowY.value = point.y - touchOrigin.current.y;
      const dy = point.y - current.lastY;
      current.lastX = point.x;
      current.lastY = point.y;
      if (!current.moved && Math.hypot(point.x - current.startX, point.y - current.startY) >= TAP_SLOP) current.moved = true;
      current.scrollAccum += dy;
      const notches = Math.trunc(current.scrollAccum / SCROLL_NOTCH_PX);
      if (notches !== 0) {
        current.scrollAccum -= notches * SCROLL_NOTCH_PX;
        enqueueWheel(notches * 120);
      }
      return;
    }
    if (current.mode === 'scroll') {
      current.ignored = true;
      return;
    }
    const point = touches[0];
    glowX.value = point.pageX - touchOrigin.current.x;
    glowY.value = point.pageY - touchOrigin.current.y;
    const dx = point.pageX - current.lastX;
    const dy = point.pageY - current.lastY;
    current.lastX = point.pageX;
    current.lastY = point.pageY;
    if (!current.moved) {
      if (Math.hypot(point.pageX - current.startX, point.pageY - current.startY) < TAP_SLOP) return;
      current.moved = true;
    }
    pending.current.dx += dx * MOVE_GAIN;
    pending.current.dy += dy * MOVE_GAIN;
    scheduleMove();
  };

  const end = () => {
    glowOpacity.value = withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System });
    glowScale.value = withTiming(1.35, { duration: 180, reduceMotion: ReduceMotion.System });
    const current = gesture.current;
    gesture.current = null;
    if (!current || current.ignored) return;
    if (current.moved) return;
    void Haptics.selectionAsync().catch(() => undefined);
    if (current.maxTouches >= 2) enqueueClick('right');
    else enqueueClick('left');
  };

  const touchStart = (event: GestureResponderEvent) => {
    const current = gesture.current;
    const touches = event.nativeEvent.touches as unknown as TouchPoint[];
    if (!current || current.ignored || !touches) return;
    if (touches.length >= 2 && current.mode !== 'scroll') enterScroll(touches);
    if (touches.length > 0) { const point = center(touches); glowX.value = point.x - touchOrigin.current.x; glowY.value = point.y - touchOrigin.current.y; }
  };

  return (
    <View
      className="mx-3 mt-2 flex-1 overflow-hidden rounded-[20px] border border-border bg-surface"
      accessibilityRole="adjustable"
      accessibilityLabel="远程电脑触摸板"
      accessibilityHint="单指滑动移动鼠标；点按左键；双指滑动滚动；双指轻点右键"
      accessible={false}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderGrant={start}
      onResponderMove={move}
      onResponderRelease={end}
      onResponderTerminate={() => { gesture.current = null; glowOpacity.value = withTiming(0, { duration: 120 }); }}
      onResponderTerminationRequest={() => false}
      onTouchStart={touchStart}
    >
      <PixelWhale className="absolute inset-0" playSignal={whalePlaySignal} tintColor={tintColor} restingOpacity={0.15} />
      <Animated.View pointerEvents="none" style={[glowStyle, { position: 'absolute', left: 0, top: 0, width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: 'rgba(77,107,254,0.65)', backgroundColor: 'rgba(77,107,254,0.14)' }]} />
      <View pointerEvents="none" className="absolute bottom-3 left-0 right-0 items-center gap-1">
        <MousePointerIcon size={20} color={tintColor} />
        <Text className="text-center text-[11px] leading-4 text-muted">触摸板 · 单指移动 / 点按左键 · 双指滑动滚轮</Text>
      </View>
    </View>
  );
}
