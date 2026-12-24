import { type ComponentProps, type ComponentRef, type ComponentType, type ReactNode, type RefObject } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useResolveClassNames, useUniwind } from "uniwind";

// MaskedView 0.3 still types its ref using NativeMethods, removed in RN 0.88.
const Mask = MaskedView as unknown as ComponentType<ComponentProps<typeof View> & { maskElement: ReactNode }>;

/**
 * A soft page-coloured fade with a masked real backdrop blur underneath.
 * Use it at the top/bottom edge of a scrolling surface instead of a hard cut
 * (border or abrupt clip). The body under this overlay needs a BlurTargetView
 * and the same target ref. Pointer events pass straight through.
 */
export function BlurFadeEdge({
  blurTarget,
  edge = "top",
  height = 32,
  intensity = 100,
  style,
}: {
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  edge?: "top" | "bottom";
  height?: number;
  intensity?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useUniwind();
  const dark = theme === "dark";
  const { backgroundColor } = useResolveClassNames("bg-background");
  const page = typeof backgroundColor === "string" ? backgroundColor : dark ? "#0e0f13" : "#fcfcfc";
  const top = edge === "top";
  const maskColors = top ? (["black", "black", "transparent"] as const) : (["transparent", "black", "black"] as const);
  const pageColors = top ? ([page, page, "transparent"] as const) : (["transparent", page, page] as const);
  const locations = top ? ([0, 0.35, 1] as const) : ([0, 0.65, 1] as const);
  return (
    <Mask
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ height }, style]}
      maskElement={<LinearGradient colors={maskColors} locations={locations} style={StyleSheet.absoluteFill} />}
    >
      <BlurView
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        intensity={intensity}
        blurReductionFactor={2}
        tint={dark ? "dark" : "light"}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient colors={pageColors} locations={locations} style={StyleSheet.absoluteFill} />
    </Mask>
  );
}
