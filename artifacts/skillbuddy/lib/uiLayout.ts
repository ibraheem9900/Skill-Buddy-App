/**
 * Pure layout maths for the glass UI.
 *
 * Every value here is derived from the safe-area insets so the tab bar, the
 * system navigation bar and scroll content cannot disagree: screens reserve
 * `screenBottomPadding(insetBottom)` and the bar itself is
 * `tabBarHeight(insetBottom)` tall. Kept free of React Native imports so the
 * node test harness can exercise it directly.
 */
import { TAB_BAR_HEIGHT } from './tabNav';

/** Minimum finger target recommended by both platforms. */
export const MIN_TOUCH_TARGET = 44;

/** The glass bar never sits closer than this to the screen edge. */
export const TAB_BAR_MIN_PADDING = 8;

/** Breathing room between scroll content and the bar / system bar. */
export const TAB_CONTENT_GAP = 16;

/** Height of the glass tab bar including the system navigation inset. */
export function tabBarHeight(insetBottom: number | null | undefined): number {
  return TAB_BAR_HEIGHT + Math.max(0, insetBottom ?? 0);
}

/** Inner padding under the tab icons so they clear the gesture/3-button bar. */
export function tabBarPaddingBottom(insetBottom: number | null | undefined): number {
  return Math.max(insetBottom ?? 0, TAB_BAR_MIN_PADDING);
}

/**
 * Bottom padding a tab screen's scroll content needs so the last row is never
 * hidden behind the bar. Extra space handles floating buttons / sticky CTAs.
 */
export function screenBottomPadding(
  insetBottom: number | null | undefined,
  extra: number = 0
): number {
  return tabBarHeight(insetBottom) + TAB_CONTENT_GAP + Math.max(0, extra);
}

/** Top padding for a header: below the status bar, with a little air. */
export function screenTopPadding(insetTop: number | null | undefined): number {
  return Math.max(0, insetTop ?? 0) + 8;
}

/** A fixed bottom CTA must clear the bar plus the inset and still breathe. */
export function stickyCtaBottom(
  insetBottom: number | null | undefined,
  aboveTabBar: boolean
): number {
  return (aboveTabBar ? tabBarHeight(insetBottom) : Math.max(0, insetBottom ?? 0)) + 12;
}
