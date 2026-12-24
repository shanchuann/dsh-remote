import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useResolveClassNames } from 'uniwind';
import { useSelectionColor } from '../../hooks/use-selection-color';
import type { QueuedPrompt, QueuedPromptUpdate } from '../../lib/types';

/** Compact, content-sized queue dock: queued prompts sit above the composer. */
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
  if (items.length === 0) return null;
  const queued = items.filter((item) => item.placement === 'queued');
  const steering = items.filter((item) => item.placement === 'steering');
  const editing = editingId === null ? undefined : queued.find((item) => item.id === editingId);
  const guide = async (id: string) => {
    if (guidingId !== null) return;
    setGuidingId(id);
    try { await onUpdate(id, { kind: 'steer' }); }
    finally { setGuidingId(null); }
  };
  return (
    <View className="gap-1.5 px-4 pb-1">
      <Text className="px-1 text-[11px] font-medium text-muted">
        {queued.length > 0 ? '排队中 · ' + queued.length : '正在引导'}
        {queued.length > 0 && steering.length > 0 ? ' · 引导中 ' + steering.length : ''}
      </Text>
      {queued.map((item) => item.id === editing?.id ? (
        <QueueEditRow
          key={item.id}
          item={item}
          onCancel={() => setEditingId(null)}
          onSave={async (text) => {
            const ok = await onUpdate(item.id, { kind: 'edit', text });
            if (ok) setEditingId(null);
            return ok;
          }}
        />
      ) : (
        <View key={item.id} className="flex-row items-start gap-2 rounded-2xl border border-border bg-surface px-3 py-2">
          <View className="min-w-0 flex-1 justify-center gap-0.5">
            {item.text.trim() ? <Text numberOfLines={2} className="text-sm leading-5 text-foreground">{item.text}</Text> : null}
            {item.imageCount || item.fileCount ? (
              <Text className="text-[11px] text-muted">
                {[item.imageCount ? '图片 ×' + item.imageCount : '', item.fileCount ? '文件 ×' + item.fileCount : ''].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
          </View>
          <View className="flex-row items-center gap-1.5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="编辑排队消息"
              accessibilityState={{ disabled: !enabled || !!(item.imageCount || item.fileCount) }}
              disabled={!enabled || !!(item.imageCount || item.fileCount)}
              hitSlop={6}
              onPress={() => setEditingId(item.id)}
              className="min-h-9 justify-center rounded-full border border-border bg-background px-2.5 active:bg-surface disabled:opacity-40"
            >
              <Text className="text-[11px] font-medium text-foreground">编辑</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="将排队消息引导到当前回复"
              accessibilityState={{ disabled: !enabled || !running || guidingId !== null }}
              disabled={!enabled || !running || guidingId !== null}
              hitSlop={6}
              onPress={() => void guide(item.id)}
              className="min-h-9 justify-center rounded-full bg-primary/10 px-2.5 active:opacity-70 disabled:opacity-40"
            >
              <Text className="text-[11px] font-medium text-primary">{guidingId === item.id ? '引导中…' : '引导'}</Text>
            </Pressable>
          </View>
        </View>
      ))}
      {steering.map((item) => (
        <View key={item.id} className="flex-row items-center gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-3 py-2">
          <Text className="text-[11px] font-medium text-primary">正在引导</Text>
          <Text numberOfLines={1} className="min-w-0 flex-1 text-xs text-muted">{item.text || (item.imageCount ? '图片 ×' + item.imageCount : '排队消息')}</Text>
        </View>
      ))}
    </View>
  );
}

function QueueEditRow({
  item,
  onCancel,
  onSave,
}: {
  item: QueuedPrompt;
  onCancel: () => void;
  onSave: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState(item.text);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const selectionColor = useSelectionColor();
  const { color: foreground } = useResolveClassNames('text-foreground');
  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await onSave(trimmed);
    if (!ok) { setSaving(false); setFailed(true); }
  };
  return (
    <View className="gap-2 rounded-2xl border border-primary/50 bg-surface px-3 py-2">
      <TextInput
        autoFocus
        multiline
        value={text}
        onChangeText={(next) => { setText(next); if (failed) setFailed(false); }}
        selectionColor={selectionColor}
        cursorColor={typeof foreground === 'string' ? foreground : undefined}
        accessibilityLabel="编辑排队消息"
        className="max-h-28 p-0 text-sm leading-5 text-foreground"
        style={{ textAlignVertical: 'top' }}
      />
      {failed ? <Text className="text-[11px] text-destructive">保存失败，请重试</Text> : null}
      <View className="flex-row items-center justify-end gap-2">
        <Pressable accessibilityRole="button" accessibilityLabel="取消编辑" hitSlop={6} disabled={saving} onPress={onCancel} className="min-h-9 justify-center rounded-full px-2.5 active:bg-background disabled:opacity-40">
          <Text className="text-xs text-muted">取消</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="保存排队消息" accessibilityState={{ disabled: saving || !text.trim() }} disabled={saving || !text.trim()} hitSlop={6} onPress={() => void submit()} className="min-h-9 justify-center rounded-full bg-primary px-3 active:opacity-80 disabled:opacity-40">
          <Text className="text-xs font-medium text-on-primary">{saving ? '保存中…' : '保存'}</Text>
        </Pressable>
      </View>
    </View>
  );
}
