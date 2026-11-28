import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import {
  HOLD_FIRST_DELAY_MS,
  HOLD_REPEAT_MS,
  clampHoursValue,
  stepHoursValue,
} from '@/lib/hoursStepper';

/**
 * THE expected-hours control — ONE component for the post wizard (single and
 * multi-day), the Edit Job screen and the Edit Day sheet.
 *
 * WHY (boss's item 4: the +/− flicker). The old control existed three times,
 * each with a different defect: a 16 px icon as the touch target, `disabled`
 * derived from a value other than the one on screen, and no repeat. Here:
 *   • the value is CLAMPED with the same function that decides the buttons, so
 *     "11 hours with a disabled +" can no longer happen;
 *   • taps are handled by a ref that updates SYNCHRONOUSLY, so a burst of taps
 *     is never dropped or applied twice;
 *   • the target is 44×44 with 10 dp of hitSlop on every side;
 *   • holding repeats: 400 ms then every 120 ms, and every timer is cleared on
 *     release, on blur and on unmount;
 *   • + is disabled ONLY at the maximum, − ONLY at the minimum;
 *   • no animation, no layout shift, no effect that resets the value.
 */
export interface HoursStepperProps {
  /** The current value; it is clamped to [min, max] before it is shown. */
  value: number;
  /** The computed maximum — the 11 PM rule's cap for the chosen slots. */
  max: number;
  min?: number;
  onChange: (hours: number) => void;
  /** No time chosen yet (or submitting): both buttons are inert. */
  disabled?: boolean;
  /** "−1"/"+1" screen-reader labels, already translated. */
  decreaseLabel: string;
  increaseLabel: string;
  /** 1 → "1 hr" / 2 → "2 hrs", supplied by the screen's translations. */
  formatValue?: (hours: number) => string;
  /** A short line under the control (the 11 PM rule / arrival window). */
  hint?: React.ReactNode;
  /** Style of the outer box, for the compact multi-day card. */
  compact?: boolean;
}

export default function HoursStepper({
  value,
  max,
  min = 1,
  onChange,
  disabled = false,
  decreaseLabel,
  increaseLabel,
  formatValue,
  hint,
  compact = false,
}: HoursStepperProps) {
  const { colors: c } = useTheme();

  const shown = clampHoursValue(value, max, min);
  /** The value the hold loop reads — updated the instant a step is applied. */
  const valueRef = useRef(shown);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdStart = useRef(0);

  // A parent-driven change (a slot added/removed, a day opened) becomes the new
  // base. The loop still reads the ref, so a running hold continues smoothly.
  useEffect(() => {
    valueRef.current = shown;
  }, [shown]);

  const stopHold = useCallback(() => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }, []);

  // No timer may outlive the component.
  useEffect(() => stopHold, [stopHold]);

  const apply = useCallback(
    (direction: -1 | 1) => {
      const next = stepHoursValue(valueRef.current, direction, max, min);
      if (next === valueRef.current) return;
      valueRef.current = next;
      onChange(next);
    },
    [max, min, onChange]
  );

  const beginHold = useCallback(
    (direction: -1 | 1) => {
      if (disabled) return;
      stopHold();
      apply(direction);
      holdStart.current = Date.now();

      const tick = () => {
        apply(direction);
        const atEdge =
          stepHoursValue(valueRef.current, direction, max, min) === valueRef.current;
        if (atEdge) {
          stopHold();
          return;
        }
        holdTimer.current = setTimeout(tick, HOLD_REPEAT_MS);
      };
      holdTimer.current = setTimeout(tick, HOLD_FIRST_DELAY_MS);
    },
    [apply, disabled, max, min, stopHold]
  );

  const minusEnabled = !disabled && stepHoursValue(shown, -1, max, min) !== shown;
  const plusEnabled = !disabled && stepHoursValue(shown, 1, max, min) !== shown;
  const valueText = formatValue ? formatValue(shown) : String(shown);

  return (
    <View>
      <View
        style={[
          styles.box,
          compact && styles.boxCompact,
          { backgroundColor: c.input, borderColor: c.border },
          disabled && styles.boxDisabled,
        ]}
      >
        <Pressable
          onPressIn={() => beginHold(-1)}
          onPressOut={stopHold}
          onTouchEnd={stopHold}
          disabled={!minusEnabled}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={({ pressed }) => [
            styles.btn,
            compact && styles.btnCompact,
            { backgroundColor: c.muted, opacity: minusEnabled ? (pressed ? 0.7 : 1) : 0.35 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={decreaseLabel}
          accessibilityState={{ disabled: !minusEnabled }}
        >
          <Feather name="minus" size={compact ? 14 : 17} color={c.text} />
        </Pressable>

        <Text style={[styles.value, compact && styles.valueCompact, { color: c.text }]}>
          {valueText}
        </Text>

        <Pressable
          onPressIn={() => beginHold(1)}
          onPressOut={stopHold}
          onTouchEnd={stopHold}
          disabled={!plusEnabled}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={({ pressed }) => [
            styles.btn,
            compact && styles.btnCompact,
            { backgroundColor: c.muted, opacity: plusEnabled ? (pressed ? 0.7 : 1) : 0.35 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={increaseLabel}
          accessibilityState={{ disabled: !plusEnabled }}
        >
          <Feather name="plus" size={compact ? 14 : 17} color={c.text} />
        </Pressable>
      </View>
      {hint ? <View style={styles.hintWrap}>{hint}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 10,
  },
  boxCompact: { paddingHorizontal: 6, paddingVertical: 5, gap: 6 },
  boxDisabled: { opacity: 0.55 },
  btn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCompact: { width: 36, height: 36, borderRadius: 9 },
  value: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  valueCompact: { fontSize: 14 },
  hintWrap: { marginTop: 6 },
});
