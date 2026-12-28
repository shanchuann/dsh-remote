import { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, type StyleProp, type ViewStyle, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

// The atlas is rendered at 2x (384×216 per frame) in a 10-column layout so its
// dots stay crisp on phone screens; 12 columns at 2x would exceed 4096 px wide.
const ATLAS_COLUMNS = 10;
const FRAME_COUNT = 137;
const PLAY_DURATION_MS = 5700;
const FRAME_RATIO = 108 / 192;
const ATLAS = require('../../../assets/images/pixel-whale-atlas.png');

type Props = {
  /** Increment to replay the breach. */
  playSignal?: number;
  /** Play once on first mount. */
  autoPlay?: boolean;
  tintColor?: string;
  restingOpacity?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * DSH's new-chat whale, ported from the official home-whale renderer.
 * The bundled atlas holds 137 frames of the breach ripple. It starts transparent,
 * plays the sequence once when triggered, and ends on the transparent final
 * frame; a later trigger always starts again from frame 0.
 */
export function PixelWhale({
  playSignal = 0,
  autoPlay = false,
  tintColor = '#111827',
  restingOpacity = 0.4,
  className,
  style,
}: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [playing, setPlaying] = useState(false);
  const frame = useSharedValue(FRAME_COUNT - 1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!autoPlay && playSignal === 0) return;
    if (timer.current !== null) clearTimeout(timer.current);
    setPlaying(true);
    frame.value = 0;
    frame.value = withTiming(FRAME_COUNT - 1, { duration: PLAY_DURATION_MS, easing: Easing.linear });
    timer.current = setTimeout(() => {
      setPlaying(false);
    }, PLAY_DURATION_MS);
    return () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [autoPlay, frame, playSignal]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (Math.abs(current.width - width) < 0.5 && Math.abs(current.height - height) < 0.5 ? current : { width, height }));
  };

  const frameHeight = size.width * FRAME_RATIO;
  const top = Math.max(0, (size.height - frameHeight) / 2);
  const animatedStyle = useAnimatedStyle(() => {
    const index = Math.max(0, Math.min(FRAME_COUNT - 1, Math.round(frame.value)));
    return {
      transform: [
        { translateX: -(index % ATLAS_COLUMNS) * size.width },
        { translateY: -Math.floor(index / ATLAS_COLUMNS) * frameHeight },
      ],
    };
  }, [frameHeight, size.width, top]);

  if (size.width <= 0) {
    return <View className={className} style={style} onLayout={onLayout} pointerEvents="none" />;
  }

  return (
    <View className={className} style={[{ overflow: 'hidden' }, style]} onLayout={onLayout} pointerEvents="none" accessible={false}>
      <View style={{ position: 'absolute', left: 0, top, width: size.width, height: frameHeight, overflow: 'hidden' }}>
        <Animated.Image
          source={ATLAS}
          resizeMode="stretch"
          fadeDuration={0}
          style={[
            {
              position: 'absolute',
              left: 0,
              top: 0,
              width: size.width * ATLAS_COLUMNS,
              height: frameHeight * Math.ceil(FRAME_COUNT / ATLAS_COLUMNS),
              opacity: playing ? Math.max(restingOpacity, 0.65) : restingOpacity,
              tintColor,
            },
            animatedStyle,
          ]}
        />
      </View>
    </View>
  );
}
