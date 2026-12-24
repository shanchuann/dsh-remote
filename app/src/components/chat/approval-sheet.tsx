import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppButton } from "../common/app-button";
import { MorphingModal } from "../morphing-modal";
import { useSelectionColor } from "../../hooks/use-selection-color";

export type PendingApprovalLike = {
  id: string;
  tool?: string;
  displayReason?: string;
  reason?: string;
  callId?: string;
};

/**
 * Blocking approval prompt for the conversation. beUI's MorphingModal is
 * anchored to the top edge so the decision stays in view while the transcript
 * remains readable underneath. Allow once / Reject match the desktop card's
 * tool-approval policy (the mobile protocol only carries one-shot decisions).
 * MorphingModal keeps the previous view during its exit animation, so the
 * approval can become null without an extra local snapshot.
 */
export function ApprovalSheet({ approval, submitting = false, pendingCount = 1, onAllow, onReject }: {
  approval?: PendingApprovalLike | null;
  submitting?: boolean | "allow" | "reject";
  pendingCount?: number;
  onAllow: () => void;
  onReject: () => void;
}) {
  const insets = useSafeAreaInsets();
  const selectionColor = useSelectionColor();
  const busy = submitting !== false;
  const allowing = submitting === true || submitting === "allow";
  const rejecting = submitting === "reject";
  const description = approval
    ? approval.displayReason ?? approval.reason ?? (approval.tool ? "工具：" + approval.tool : "宿主请求执行工具，请选择是否允许。")
    : "";
  return (
    <MorphingModal
      view={approval ? approval.id : null}
      onClose={() => undefined}
      dismissible={false}
      placement="top"
      topInset={insets.top}
      accessibilityLabel="等待审批"
      className="bg-surface"
    >
      {approval ? (
        <View className="gap-3">
          <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite">
            <View className="size-2 rounded-full bg-warning" />
            <Text className="flex-1 text-xs font-semibold tracking-wide text-warning">等待审批</Text>
            {pendingCount > 1 ? (
              <View className="rounded-full bg-warning/10 px-2 py-0.5">
                <Text className="text-[11px] font-medium tabular-nums text-warning">还有 {pendingCount - 1} 项</Text>
              </View>
            ) : null}
          </View>
          <View className="gap-1.5">
            <Text className="text-base font-semibold leading-6 text-foreground">是否允许执行工具？</Text>
            {approval.tool ? (
              <View className="flex-row items-center gap-2 self-start rounded-lg border border-border bg-background px-2 py-1">
                <Text className="text-[11px] text-muted">工具</Text>
                <Text selectable selectionColor={selectionColor} numberOfLines={1} className="shrink font-mono text-xs text-foreground">{approval.tool}</Text>
              </View>
            ) : null}
            <Text selectable selectionColor={selectionColor} className="text-sm leading-5 text-muted">{description}</Text>
          </View>
          <View className="flex-row gap-2 pt-1">
            <View className="flex-1">
              <AppButton size="md" variant="outline" disabled={busy} loading={rejecting} onPress={onReject} accessibilityLabel="拒绝执行">拒绝</AppButton>
            </View>
            <View className="flex-1">
              <AppButton size="md" disabled={busy} loading={allowing} onPress={onAllow} accessibilityLabel="允许本次执行">允许一次</AppButton>
            </View>
          </View>
        </View>
      ) : null}
    </MorphingModal>
  );
}

export const ApprovalPopup = ApprovalSheet;
