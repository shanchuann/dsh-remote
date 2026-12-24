import { useResolveClassNames } from 'uniwind';

/**
 * Translucent brand tint for text selection highlights.
 *
 * Android paints TextInput/Text selectionColor directly behind the glyphs.
 * An opaque text color (the old `foreground` value) turns the selection into a
 * solid block that hides the selected words and whatever sits beneath them.
 * Deriving the tint from the theme keeps it readable in light and dark mode.
 */
export function useSelectionColor(): string {
  const { backgroundColor } = useResolveClassNames('bg-primary/35');
  return typeof backgroundColor === 'string' ? backgroundColor : 'rgba(77, 107, 254, 0.35)';
}
