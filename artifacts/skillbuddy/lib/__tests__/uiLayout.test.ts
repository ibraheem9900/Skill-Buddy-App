/**
 * The glass UI must never draw under the system bars.
 *
 * These checks pin the padding maths the tab bar and every tab screen use, so a
 * 3-button Android bar, a gesture bar and the iOS home indicator all leave the
 * last row visible.
 */
import {
  MIN_TOUCH_TARGET,
  TAB_BAR_MIN_PADDING,
  TAB_CONTENT_GAP,
  screenBottomPadding,
  screenTopPadding,
  stickyCtaBottom,
  tabBarHeight,
  tabBarPaddingBottom,
} from '../uiLayout';
import { TAB_BAR_HEIGHT } from '../tabNav';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function check(label: string, ok: boolean) {
  if (ok) passed += 1;
  else {
    failures.push(label);
    console.log(`FAIL ${label}`);
  }
}

function eq<T>(label: string, actual: T, expected: T) {
  check(`${label} (got ${String(actual)}, want ${String(expected)})`, actual === expected);
}

/* ── 1. The bar grows with the inset, never shrinks ──────────────────────── */

eq('no inset keeps the base height', tabBarHeight(0), TAB_BAR_HEIGHT);
eq('a 3-button bar adds its inset', tabBarHeight(48), TAB_BAR_HEIGHT + 48);
eq('a gesture bar adds its inset', tabBarHeight(24), TAB_BAR_HEIGHT + 24);
eq('a missing inset is treated as zero', tabBarHeight(undefined), TAB_BAR_HEIGHT);
eq('a negative inset cannot shrink the bar', tabBarHeight(-20), TAB_BAR_HEIGHT);

/* ── 2. Inner padding never goes below the minimum ───────────────────────── */

eq('a tiny inset still keeps 8 px', tabBarPaddingBottom(0), TAB_BAR_MIN_PADDING);
eq('a 3-button bar keeps its own inset', tabBarPaddingBottom(48), 48);
eq('the padding is never negative', tabBarPaddingBottom(-5), TAB_BAR_MIN_PADDING);

/* ── 3. Content clears the bar and the system bar ────────────────────────── */

eq('content padding = bar + gap', screenBottomPadding(0), TAB_BAR_HEIGHT + TAB_CONTENT_GAP);
eq(
  'content padding includes the inset',
  screenBottomPadding(34),
  TAB_BAR_HEIGHT + 34 + TAB_CONTENT_GAP
);
eq(
  'extra space is additive (floating CTA)',
  screenBottomPadding(34, 80),
  TAB_BAR_HEIGHT + 34 + TAB_CONTENT_GAP + 80
);
eq('a negative extra is ignored', screenBottomPadding(0, -40), TAB_BAR_HEIGHT + TAB_CONTENT_GAP);
check('content padding always exceeds the bar', screenBottomPadding(0) > tabBarHeight(0));

/* ── 4. Header top padding clears the status bar ─────────────────────────── */

eq('no status bar still gets 8 px', screenTopPadding(0), 8);
eq('a status bar inset is honoured', screenTopPadding(44), 52);
eq('top padding is never negative', screenTopPadding(-3), 8);

/* ── 5. Sticky CTAs ──────────────────────────────────────────────────────── */

eq('CTA above the bar clears bar + inset', stickyCtaBottom(34, true), TAB_BAR_HEIGHT + 34 + 12);
eq('CTA inside a stack screen clears the inset only', stickyCtaBottom(34, false), 46);

/* ── 6. Constants stay usable ────────────────────────────────────────────── */

check('the touch target is at least 44 px', MIN_TOUCH_TARGET >= 44);
check('the tab bar leaves room for a 44 px item', TAB_BAR_HEIGHT >= MIN_TOUCH_TARGET);

console.log(`uiLayout: ${passed}/${passed + failures.length} assertions passed`);
if (failures.length > 0) {
  throw new Error(`${failures.length} uiLayout assertions failed`);
}
