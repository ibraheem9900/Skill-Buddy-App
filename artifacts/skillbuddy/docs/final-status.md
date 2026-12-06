# Part 8 — final status (2026-12-05)

- Branch `feature/ui-theme-20261205` (from `feature/ui-login-20261205`), never `main`.
- Shared design system in `components/ui`: GlassCard (surface/elevated/flat), Primary/Secondary/Icon/Glass buttons, GlassInput, GlassHeader, GlassSheet, ListItem/Chip/Badge, GlassBackdrop and `lib/uiLayout` (tested, 20 assertions).
- Real expo-blur is used for screen cards, the tab bar, sheets and the Services/Jobs header; list rows use translucent fill + 1 px border + shadow with no blur.
- Converted: Sign Up, Forgot/Reset Password, Verify Email, role choice, onboarding About/Privacy/language, both auth links, glass tab bar (blur, rounded top, 44 px tabs, inset padding), tab headers.
- Shared surfaces every main screen renders were converted: BottomSheet, EmptyState, JobCard, ServiceCard; inline controls on most of the 90+ stack screens were not swapped.
- `tsc -p tsconfig.json --noEmit` clean; `scripts/run-lib-tests.cjs` 98/98 files pass; locale parity green; no native config or dependency change.
- Nothing visually tested (no device or emulator).

# Part 9 — why the glass was invisible (2026-12-06)

- Root cause: `expo-blur` 57 falls back to **no blur** on Android unless the BlurView gets a `blurTarget` ref pointing at a `BlurTargetView`. Every BlurView used the deprecated `experimentalBlurMethod` only, so Android rendered flat translucent boxes.
- Fix: `components/ui/GlassBlur.tsx` — one `GlassTargetProvider` (mounted in `app/_layout.tsx`) renders the backdrop inside a single `BlurTargetView` and publishes its ref; every card, sheet, header, login card and the tab bar now blurs through `GlassBlur`. Modals use its frosted-gradient fallback (`local`), since a blur target cannot be resolved from another native window.
- The backdrop was also hidden: opaque `sceneStyle`, `contentStyle` and screen roots covered it. Those are now transparent for the five tab screens and job details, bids, bid, chat, wallet, settings; `card`, `surface`, `muted` and `input` tokens are translucent so cards read as glass without per-screen rewrites.
- Alignment: the tab bar's label box was clipped to the 44 px pill (labels truncated/mis-centred) and the bar's content overflowed 60 pt on devices with no bottom inset; the row is now centred, sizes sum to 59, and labels span the full slot. The header filter button passed its layout to the inner animated view, so it collapsed to icon height — it now sits on the touchable at exactly the search bar's height (40 in Services/Jobs, 42 on Home).
- `tsc -p tsconfig.json --noEmit` clean; `scripts/run-lib-tests.cjs` 98/98 files, `uiLayout` 20/20. Still nothing visually verified: no device or emulator.
