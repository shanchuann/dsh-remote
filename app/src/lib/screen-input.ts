/** Map a tap on the aspect-ratio preview into Host screen pixels. */
export function screenPointForTap(
  localX: number,
  localY: number,
  viewWidth: number,
  viewHeight: number,
  screenWidth: number,
  screenHeight: number,
): { x: number; y: number } | null {
  if (![localX, localY, viewWidth, viewHeight, screenWidth, screenHeight].every(Number.isFinite)) return null;
  if (viewWidth <= 0 || viewHeight <= 0 || screenWidth <= 0 || screenHeight <= 0) return null;
  const u = Math.max(0, Math.min(1, localX / viewWidth));
  const v = Math.max(0, Math.min(1, localY / viewHeight));
  return {
    x: Math.min(screenWidth - 1, Math.max(0, Math.floor(u * screenWidth))),
    y: Math.min(screenHeight - 1, Math.max(0, Math.floor(v * screenHeight))),
  };
}
