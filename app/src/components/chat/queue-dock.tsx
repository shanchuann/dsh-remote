import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useResolveClassNames } from 'uniwind';
import { useSelectionColor } from '../../hooks/use-selection-color';
import type { QueuedPrompt, QueuedPromptUpdate } from '../../lib/types';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  QueueDeleteIcon,
  QueueEditIcon,
  QueueIcon,
  QueueSteerIcon,
} from '../common/icons';

function previewOf(item: QueuedPrompt): string {
  const attachments = [
    item.imageCount ? `图片 ×${item.imageCount}` : '',
    item.fileCount ? `文件 ×${item.fileCount}` : '',
  ].filter(Boolean).join(' · ');
  return [item.text.trim(), attachments].filter(Boolean).join(' · ') || '排队消息';
}

/** PC-style queue strip attached to the top edge of the composer. */
export function QueueDock({
  items,
  running,
  enabled = true,
  onUpdate,
}: {
  items: readonly QueuedPrompt[];
  running: boolean;
  /** Host advertised queueActions; keep rows visible but inert on older hosts. */
  enabled?: boolean;
  onUpdate: (itemId: string, update: QueuedPromptUpdate) => Promise<boolean>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [guidingId, setGuidingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(true);
  const { color: mutedColor } = useResolveClassNames('text-muted');
  const muted = typeof mutedColor === 'string' ? mutedColor : undefined;
  const queued = items.filter((item) => item.placement === 'queued');
  const editing = editingId === null ? undefined : queued.find((item) => item.id === editingId);
  if (queued.length === 0) return null;
  const guide = async (id: string) => {
    if (guidingId !== null || removingId !== null) return;
    setGuidingId(id);
    try { await onUpdate(id, { kind: 'steer' }); }
    finally { setGuidingId(null); }
  };
  const remove = async (id: string) => {
    if (removingId !== null || guidingId !== null) return;
    setRemovingId(id);
    try { await onUpdate(id, { kind: 'remove' }); }
    finally { setRemovingId(null); }
  };
  const interactionActive = editing !== undefined || guidingId !== null || removingId !== null;
  const expanded = queued.length === 1 || !collapsed || interactionActive;
  const listVisible = queued.length === 1 || expanded;
  return (
    // Composer adds 12dp top padding. Cancel it and tuck the dock 10dp under
    // the capsule's rounded top so both edges read as one attached surface.
    <View pointerEvents="box-none" className="mx-6" style={{ marginBottom: -22 }}>
      <View className="overflow-hidden rounded-t-2xl border border-b-0 border-border-strong bg-surface" style={{ paddingBottom: 10 }}>
        {queued.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={queued.length + ' 条排队消息'}
            accessibilityState={{ expanded: listVisible }}
            disabled={interactionActive}
            onPress={() => { if (!interactionActive) setCollapsed((value) => !value); }}
            className="h-10 flex-row items-center gap-2.5 px-3 active:bg-background"
          >
            <QueueIcon size={14} color={muted} />
            <Text className="flex-1 text-[13px] font-medium leading-5 text-foreground">{queued.length} 条排队消息</Text>
            {listVisible
              ? <ChevronDownIcon size={14} color={muted} />
              : <ChevronUpIcon size={14} color={muted} />}
          </Pressable>
        ) : null}
        {listVisible ? queued.map((item, index) => item.id === editing?.id ? (
          <QueueEditRow
            key={item.id}
            item={item}
            bordered={index > 0}
            lead={queued.length === 1}
            onCancel={() => setEditingId(null)}
            onSave={async (text) => {
              const ok = await onUpdate(item.id, { kind: 'edit', text });
              if (ok) setEditingId(null);
              return ok;
            }}
          />
        ) : (
          <View
            key={item.id}
            className={(index > 0 ? 'border-t border-border ' : '') + 'min-h-10 flex-row items-center gap-2 py-1 pl-3 pr-1'}
          >
            {queued.length === 1 ? <QueueIcon size={14} color={muted} /> : null}
            <Text numberOfLines={1} ellipsizeMode="tail" className="min-w-0 flex-1 text-[13px] leading-5 text-foreground">
              {previewOf(item)}
            </Text>
            <View className="flex-row items-center gap-1">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="编辑排队消息"
                accessibilityState={{ disabled: !enabled || !!(item.imageCount || item.fileCount) || removingId !== null || guidingId !== null }}
                disabled={!enabled || !!(item.imageCount || item.fileCount) || removingId !== null || guidingId !== null}
                hitSlop={6}
                onPress={() => setEditingId(item.id)}
                className="h-8 w-8 items-center justify-center rounded-full active:bg-background disabled:opacity-40"
              >
                <QueueEditIcon size={16} color={muted} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="删除排队消息"
                accessibilityState={{ disabled: !enabled || removingId !== null || guidingId !== null }}
                disabled={!enabled || removingId !== null || guidingId !== null}
                hitSlop={6}
                onPress={() => void remove(item.id)}
                className="h-8 w-8 items-center justify-center rounded-full active:bg-background disabled:opacity-40"
              >
                <QueueDeleteIcon size={16} color={muted} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="将排队消息引导到当前回复"
                accessibilityState={{ disabled: !enabled || !running || guidingId !== null || removingId !== null }}
                disabled={!enabled || !running || guidingId !== null || removingId !== null}
                hitSlop={6}
                onPress={() => void guide(item.id)}
                className="h-8 w-8 items-center justify-center rounded-full active:bg-background disabled:opacity-40"
              >
                <QueueSteerIcon size={16} color={muted} />
              </Pressable>
            </View>
          </View>
        )) : null}
      </View>
    </View>
  );
}

function QueueEditRow({
  item,
  bordered,
  lead,
  onCancel,
  onSave,
}: {
  item: QueuedPrompt;
  bordered: boolean;
  lead: boolean;
  onCancel: () => void;
  onSave: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState(item.text);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const selectionColor = useSelectionColor();
  const { color: foreground } = useResolveClassNames('text-foreground');
  const { color: mutedColor } = useResolveClassNames('text-muted');
  const muted = typeof mutedColor === 'string' ? mutedColor : undefined;
  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await onSave(trimmed);
    if (!ok) { setSaving(false); setFailed(true); }
  };
  return (
    <View className={(bordered ? 'border-t border-border ' : '') + 'min-h-10 flex-row items-center gap-2 py-1 pl-3 pr-1'}>
      {lead ? <QueueIcon size={14} color={muted} /> : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <TextInput
          autoFocus
          value={text}
          onChangeText={(next) => { setText(next); if (failed) setFailed(false); }}
          selectionColor={selectionColor}
          cursorColor={typeof foreground === 'string' ? foreground : undefined}
          accessibilityLabel="编辑排队消息"
          className="min-w-0 rounded-md bg-background px-2 py-1 text-[13px] leading-5 text-foreground"
        />
        {failed ? <Text className="text-[11px] text-destructive">保存失败，请重试</Text> : null}
      </View>
      <View className="flex-row items-center gap-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="取消编辑"
          hitSlop={6}
          disabled={saving}
          onPress={onCancel}
          className="h-8 w-8 items-center justify-center rounded-full active:bg-background disabled:opacity-40"
        >
          <CloseIcon size={16} color={muted} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="保存排队消息"
          accessibilityState={{ disabled: saving || !text.trim() }}
          disabled={saving || !text.trim()}
          hitSlop={6}
          onPress={() => void submit()}
          className="h-8 w-8 items-center justify-center rounded-full active:bg-background disabled:opacity-40"
        >
          <CheckIcon size={16} color={muted} />
        </Pressable>
      </View>
    </View>
  );
}
