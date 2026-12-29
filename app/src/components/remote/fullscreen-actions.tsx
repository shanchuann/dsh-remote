import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useResolveClassNames } from 'uniwind';

import { Button } from '../button';
import {
  ChevronRightIcon,
  MinimizeIcon,
  PaperclipIcon,
  ToolIcon,
  Volume2Icon,
  VolumeXIcon,
} from '../common/icons';
import { EASE_OUT } from '../../styles/motion';

type Props = {
  audioMuted: boolean;
  clipboardBusy: boolean;
  pasteDisabled: boolean;
  onExit: () => void;
  onToggleMute: () => void;
  onPasteClipboard: () => void;
};

const ACTION_SIZE = 44;
const TOGGLE_SIZE = 48;
const ACTION_GAP = 2;
const EXPANDED_WIDTH = TOGGLE_SIZE + ACTION_SIZE * 3 + ACTION_GAP * 2;

/**
 * Fullscreen operations float in a capsule. At rest only the circular
 * operations handle is visible; tapping it slides the action buttons out to
 * the left while the handle stays anchored at the right edge.
 */
export function FullscreenActions({
  audioMuted,
  clipboardBusy,
  pasteDisabled,
  onExit,
  onToggleMute,
  onPasteClipboard,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const progress = useSharedValue(0);
  const { backgroundColor } = useResolveClassNames('bg-surface');

  useEffect(() => {
    progress.value = withTiming(expanded ? 1 : 0, { duration: 240, easing: EASE_OUT, reduceMotion: ReduceMotion.System });
  }, [expanded, progress]);

  const widthStyle = useAnimatedStyle(() => ({
    width: TOGGLE_SIZE + (EXPANDED_WIDTH - TOGGLE_SIZE) * progress.value,
  }), [progress]);

  return (
    <Animated.View
      className="overflow-hidden rounded-full"
      style={[
        {
          height: TOGGLE_SIZE,
          backgroundColor: typeof backgroundColor === 'string' ? backgroundColor : '#ffffff',
          elevation: 8,
          shadowColor: '#000000',
          shadowOpacity: 0.25,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
        },
        widthStyle,
      ]}
    >
      <View className="absolute right-0 top-0 h-12 flex-row items-center" style={{ width: EXPANDED_WIDTH }}>
        <View
          className="flex-row items-center"
          style={{ gap: ACTION_GAP }}
          pointerEvents={expanded ? 'auto' : 'none'}
          accessibilityElementsHidden={!expanded}
          importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
        >
          <View style={{ width: ACTION_SIZE, alignItems: 'center' }}>
            <Button size="icon" variant="ghost" icon={MinimizeIcon} accessibilityLabel="退出横屏全屏" className="h-11 w-11 rounded-full" onPress={onExit} />
          </View>
          <View style={{ width: ACTION_SIZE, alignItems: 'center' }}>
            <Button size="icon" variant="ghost" icon={audioMuted ? VolumeXIcon : Volume2Icon} accessibilityLabel={audioMuted ? '取消电脑静音' : '静音电脑'} className="h-11 w-11 rounded-full" onPress={onToggleMute} />
          </View>
          <View style={{ width: ACTION_SIZE, alignItems: 'center' }}>
            <Button size="icon" variant="ghost" icon={PaperclipIcon} accessibilityLabel={clipboardBusy ? '正在读取剪贴板' : '粘贴手机剪贴板文字到电脑'} disabled={pasteDisabled} className="h-11 w-11 rounded-full" onPress={onPasteClipboard} />
          </View>
        </View>
        <Button
          size="icon"
          variant="ghost"
          icon={expanded ? ChevronRightIcon : ToolIcon}
          accessibilityLabel={expanded ? '收起全屏操作' : '展开全屏操作'}
          accessibilityState={{ expanded }}
          className="h-12 w-12 rounded-full"
          onPress={() => setExpanded((value) => !value)}
        />
      </View>
    </Animated.View>
  );
}
