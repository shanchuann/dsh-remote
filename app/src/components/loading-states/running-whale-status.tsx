import { createContext, memo, type ReactNode, useContext, useEffect, useState } from 'react';
import { View, type ViewProps } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useResolveClassNames } from 'uniwind';
import { useReducedMotionPreference } from '../../hooks/use-reduced-motion';
import { runningStatusLabel } from '../../lib/running-status';

// DSH Desktop 0.3.0-rc.5 running status: running-whale@2x.png (60 frames, 50 ms each).
// The APNG frames were flattened into one alpha sprite sheet so Android needs no APNG decoder.
const WHALE_SPRITE = require('../../../assets/images/running-whale-sprite.png');
const FRAME_COUNT = 60;
const FRAME_DURATION_MS = 50;
const CYCLE_MS = FRAME_COUNT * FRAME_DURATION_MS;

const RunStartContext = createContext<number | null>(null);

/** Wall-clock start of the live turn, anchored to the Host turn/start event when available. */
export function useRunStartedAt(running: boolean, hostStartedAt: number | null = null, hostClockOffsetMs = 0): number | null {
  const [fallbackStartedAt, setFallbackStartedAt] = useState<number | null>(() => (running ? Date.now() : null));
  useEffect(() => {
    if (!running) { setFallbackStartedAt(null); return; }
    setFallbackStartedAt((current) => current ?? Date.now());
  }, [running]);
  if (!running) return null;
  // Host event timestamps use the computer's wall clock. Subtract the measured
  // device↔Host offset so reconnects keep counting from the desk's real start.
  if (typeof hostStartedAt === 'number' && Number.isFinite(hostStartedAt) && hostStartedAt > 0) {
    const offset = Number.isFinite(hostClockOffsetMs) ? hostClockOffsetMs : 0;
    return hostStartedAt - offset;
  }
  return fallbackStartedAt ?? Date.now();
}

export function RunStartProvider({
  running,
  hostStartedAt = null,
  hostClockOffsetMs = 0,
  children,
}: {
  running: boolean;
  hostStartedAt?: number | null;
  hostClockOffsetMs?: number;
  children: ReactNode;
}) {
  const startedAt = useRunStartedAt(running, hostStartedAt, hostClockOffsetMs);
  return <RunStartContext.Provider value={startedAt}>{children}</RunStartContext.Provider>;
}

/**
 * The animated whale tail from DSH Desktop's running status. One image moves
 * on the UI thread inside a clipped 16 dp box, so no per-frame JS work runs.
 */
export const RunningWhaleTail = memo(function RunningWhaleTail({ size = 16 }: { size?: number }) {
  const reduce = useReducedMotionPreference();
  const { color } = useResolveClassNames('text-primary');
  const tint = typeof color === 'string' ? color : '#4d6bfe';
  const frame = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      cancelAnimation(frame);
      frame.value = 0;
      return;
    }
    frame.value = 0;
    frame.value = withRepeat(
      withTiming(FRAME_COUNT, { duration: CYCLE_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
      -1,
      false,
    );
    return () => cancelAnimation(frame);
  }, [frame, reduce]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -(Math.floor(frame.value) % FRAME_COUNT) * size }],
  }), [size]);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, overflow: 'hidden' }}
    >
      <Animated.Image
        source={WHALE_SPRITE}
        tintColor={tint}
        fadeDuration={0}
        resizeMode="stretch"
        style={[{ width: size * FRAME_COUNT, height: size }, style]}
      />
    </View>
  );
});

const WhaleShimmerLabel = memo(function WhaleShimmerLabel({ text }: { text: string }) {
  const reduce = useReducedMotionPreference();
  const { color: deep } = useResolveClassNames('text-primary');
  const { color: shimmer } = useResolveClassNames('text-primary/50');
  const from = typeof shimmer === 'string' ? shimmer : '#4d6bfeb3';
  const to = typeof deep === 'string' ? deep : '#4d6bfe';
  const glow = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      cancelAnimation(glow);
      glow.value = 0;
      return;
    }
    glow.value = 0;
    glow.value = withRepeat(
      withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }),
      -1,
      true,
    );
    return () => cancelAnimation(glow);
  }, [glow, reduce]);
  const style = useAnimatedStyle(() => ({ color: reduce ? to : interpolateColor(glow.value, [0, 1], [from, to]) }), [from, reduce, to]);
  return <Animated.Text numberOfLines={1} className="text-[13px] font-medium leading-5 tabular-nums" style={style}>{text}</Animated.Text>;
});

export type RunningWhaleStatusProps = Omit<ViewProps, 'children'> & {
  /** Overrides the shared turn start. */
  startedAt?: number | null;
  /** Include the live run duration in the label. Defaults to true. */
  showElapsed?: boolean;
  className?: string;
};

/**
 * DSH Desktop's model-running indicator on mobile: animated whale tail,
 * shimmering "深度求索中，用时 N秒 ···" copy and a whole-second clock.
 * The clock lives in this leaf so the message list does not re-render per tick.
 */
export const RunningWhaleStatus = memo(function RunningWhaleStatus({ startedAt, showElapsed = true, className = '', ...props }: RunningWhaleStatusProps) {
  const contextStartedAt = useContext(RunStartContext);
  const [mountedAt] = useState(Date.now);
  const start = startedAt ?? contextStartedAt ?? mountedAt;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!showElapsed) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [showElapsed, start]);
  const visual = showElapsed ? runningStatusLabel(now - start) : '深度求索中';
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
      accessibilityLabel="深度求索中"
      className={'min-h-8 flex-row items-center gap-1.5 ' + className}
      {...props}
    >
      <View importantForAccessibility="no-hide-descendants" accessible={false} className="flex-row items-center gap-1.5">
        <RunningWhaleTail size={16} />
        <WhaleShimmerLabel text={visual} />
      </View>
    </View>
  );
});