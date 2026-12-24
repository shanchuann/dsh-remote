import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { ConnectionStatus } from '../../lib/types';

const LABELS: Record<ConnectionStatus, string> = {
  idle: '未连接',
  connecting: '连接中…',
  connected: '已连接',
  error: '连接异常',
};

const DOT: Record<ConnectionStatus, string> = {
  idle: 'bg-muted',
  connecting: 'bg-warning',
  connected: 'bg-success',
  error: 'bg-destructive',
};

/** Small connection pill: colored dot + host name + status text. */
export function ConnectionBadge({
  status,
  hostName,
  compact = false,
  action,
}: {
  status: ConnectionStatus;
  hostName?: string;
  compact?: boolean;
  /** Optional small action rendered inside the same capsule (e.g. settings). */
  action?: { icon: ReactNode; accessibilityLabel: string; onPress: () => void };
}) {
  const label = LABELS[status];
  return (
    <View className="min-w-0 max-w-full flex-row items-center overflow-hidden rounded-full border border-border bg-surface">
      <View className={'min-w-0 flex-row items-center gap-2 py-2 pl-3 ' + (action ? 'pr-2' : 'pr-3')}>
        <View className={'h-2 w-2 rounded-full ' + DOT[status]} />
        <Text className="shrink text-xs leading-4 text-muted" numberOfLines={1}>
          {compact ? label : hostName ? hostName + ' · ' + label : label}
        </Text>
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel}
          hitSlop={6}
          onPress={action.onPress}
          className="h-9 w-9 items-center justify-center border-l border-border active:bg-background"
        >
          {action.icon}
        </Pressable>
      ) : null}
    </View>
  );
}
