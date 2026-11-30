export type Rect = { left: number; top: number; right: number; bottom: number };

export const menuAligns = ["end", "start"] as const;
export type MenuAlign = (typeof menuAligns)[number];

// The prototype's `posMenu` (R23): below the anchor, its right edge (`end`) or
// its left edge (`start`) on the anchor's, above when it does not fit, and 8 px
// from the edges of the window. With `beside` (TOKI-147 R6) it is 12 px to the right of the
// anchor instead, its foot on the anchor's foot, and still 8 px inside the window; `align` is
// then not read.
export function computeMenuPosition({
  anchor,
  menu,
  viewport,
  align,
  beside = false,
}: {
  anchor: Rect;
  menu: { width: number; height: number };
  viewport: { width: number; height: number };
  align: MenuAlign;
  beside?: boolean;
}): { left: number; top: number } {
  const insideX = (x: number) =>
    Math.max(8, Math.min(x, viewport.width - menu.width - 8));
  if (beside) {
    const foot = Math.min(
      anchor.bottom - menu.height,
      viewport.height - menu.height - 8,
    );
    return { left: insideX(anchor.right + 12), top: Math.max(8, foot) };
  }
  let left = align === "end" ? anchor.right - menu.width : anchor.left;
  let top = anchor.bottom + 4;
  if (top + menu.height > viewport.height - 8) {
    top = Math.max(8, anchor.top - menu.height - 4);
  }
  left = insideX(left);
  return { left, top };
}
