import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SectionCard } from '../common/screen';
import { AppButton } from '../common/app-button';
import { useSelectionColor } from '../../hooks/use-selection-color';
import { MorphingModal } from '../morphing-modal';
import { cancelVoiceDownload, downloadVoice, refreshVoice, removeVoice, useVoice, voicePreferences } from '../../lib/voice';

const languages = [['auto', '自动'], ['zh', '普通话'], ['yue', '粤语'], ['en', '英语'], ['ja', '日语'], ['ko', '韩语']] as const;

/** Model facts shown in the confirmation popup before any download starts. */
export const VOICE_MODEL_INFO = {
  name: 'SenseVoiceSmall',
  quantization: 'INT8',
  runtime: 'sherpa-onnx',
  languageSummary: '自动 / 普通话 / 粤语 / 英语 / 日语 / 韩语',
  source: 'hf-mirror.com（国内镜像）',
  verification: '下载完成后校验 SHA-256',
  privacy: '识别完全在手机本地运行，录音不上传',
} as const;

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-start justify-between gap-4 py-1">
      <Text className="text-xs text-muted">{label}</Text>
      <Text className="flex-1 text-right text-xs leading-5 text-foreground">{value}</Text>
    </View>
  );
}

export function VoiceSettings() {
  const state = useVoice();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const selectionColor = useSelectionColor();
  useEffect(() => { void refreshVoice().catch(() => undefined); }, []);
  const downloading = state.phase === 'downloading' || state.phase === 'verifying';
  const inUse = state.phase === 'recording' || state.phase === 'recognizing';
  const progress = Math.min(1, (state.downloaded ?? 0) / Math.max(1, state.bytes));
  const sizeMb = Math.round(state.bytes / 1_000_000);
  const status = state.ready ? '已就绪' : downloading ? state.phase === 'verifying' ? '正在校验' : Math.round(progress * 100) + '%' : '未下载';

  function remove() {
    Alert.alert('删除语音模型', '删除后需重新下载才能使用语音输入。', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => {
        setBusy(true);
        void removeVoice().catch(e => Alert.alert('删除失败', e.message)).finally(() => setBusy(false));
      } },
    ]);
  }

  function confirmDownload() {
    setConfirmOpen(false);
    void downloadVoice();
  }

  const actionLabel = downloading ? '取消下载' : state.ready ? '删除模型' : '下载模型';
  const pressAction = () => {
    if (busy || inUse) return;
    if (downloading) { cancelVoiceDownload(); return; }
    if (state.ready) { remove(); return; }
    setConfirmOpen(true);
  };

  return (
    <>
      <SectionCard title="本地语音输入">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="text-base font-medium text-foreground">{VOICE_MODEL_INFO.name.replace('Small', '')}</Text>
          <Text className={'text-xs ' + (state.ready ? 'text-success' : 'text-muted')} accessibilityLiveRegion="polite">{status}</Text>
        </View>
        <Text className="mt-2 text-xs leading-5 text-muted">离线识别，录音留在手机。约 {sizeMb} MB，使用国内镜像下载。</Text>
        {!state.supported ? <Text className="mt-3 text-xs text-muted">请安装支持本地语音的 Android APK。</Text> : (
          <View className="mt-4 gap-3">
            {downloading ? (
              <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} className="h-1 overflow-hidden rounded-full bg-border">
                <View className="h-1 bg-primary" style={{ width: `${Math.max(2, progress * 100)}%` }} />
              </View>
            ) : null}
            {state.error ? <Text selectable selectionColor={selectionColor} className="text-xs leading-5 text-destructive">{state.error}</Text> : null}
            {state.ready && !downloading ? (
              <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1" accessibilityRole="radiogroup" accessibilityLabel="识别语言">
                <Text className="text-xs text-muted">识别语言</Text>
                {languages.map(([value, label]) => {
                  const selected = state.language === value;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected, disabled: inUse }}
                      accessibilityLabel={'识别语言：' + label}
                      disabled={inUse}
                      hitSlop={6}
                      onPress={() => { void voicePreferences({ language: value }).catch(() => Alert.alert('无法保存语言设置')); }}
                      className={'min-h-8 justify-center py-1 active:opacity-60 ' + (inUse ? 'opacity-50' : '')}
                    >
                      <Text className={(selected ? 'font-semibold text-primary' : 'text-muted') + ' text-xs'}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {/* Exactly one action button for every model state. */}
            <AppButton
              size="md"
              className="min-h-11"
              variant={state.ready || downloading ? 'secondary' : 'primary'}
              disabled={busy || inUse}
              loading={busy}
              onPress={pressAction}
              accessibilityLabel={actionLabel}
            >
              {actionLabel}
            </AppButton>
          </View>
        )}
      </SectionCard>
      <MorphingModal
        view={confirmOpen ? 'download-voice-model' : null}
        onClose={() => setConfirmOpen(false)}
        bottomInset={insets.bottom}
        accessibilityLabel="确认下载语音模型"
        className="bg-surface"
      >
        <View className="gap-4">
          <View className="gap-1">
            <Text className="text-lg font-semibold text-foreground">下载语音模型？</Text>
            <Text className="text-sm leading-5 text-muted">请确认将下载到手机的模型；确认前不会开始下载。</Text>
          </View>
          <View className="gap-0.5 rounded-2xl border border-border bg-background px-3.5 py-2">
            <InfoRow label="模型" value={VOICE_MODEL_INFO.name + ' · ' + VOICE_MODEL_INFO.quantization} />
            <InfoRow label="推理引擎" value={VOICE_MODEL_INFO.runtime} />
            <InfoRow label="支持语言" value={VOICE_MODEL_INFO.languageSummary} />
            <InfoRow label="下载来源" value={VOICE_MODEL_INFO.source} />
            <InfoRow label="下载大小" value={'约 ' + sizeMb + ' MB'} />
            <InfoRow label="完整性" value={VOICE_MODEL_INFO.verification} />
            <InfoRow label="隐私" value={VOICE_MODEL_INFO.privacy} />
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <AppButton size="md" variant="outline" onPress={() => setConfirmOpen(false)}>取消</AppButton>
            </View>
            <View className="flex-1">
              <AppButton size="md" onPress={confirmDownload}>下载模型</AppButton>
            </View>
          </View>
        </View>
      </MorphingModal>
    </>
  );
}