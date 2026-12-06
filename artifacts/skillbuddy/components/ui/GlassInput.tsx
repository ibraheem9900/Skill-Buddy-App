/**
 * GlassInput — the one text field used across the app.
 *
 * Keeps the focus border, inline error, optional leading icon and the
 * show/hide password toggle in a single place, and forwards every remaining
 * TextInput prop (keyboardType, autoComplete, returnKeyType, testID…) so screens
 * never need to rebuild the chrome.
 */
import React, { forwardRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import PressableScale from '@/components/PressableScale';
import { useColors } from '@/hooks/useColors';
import { useLanguage } from '@/context/LanguageContext';
import { useGlass } from './theme';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

interface Props extends Omit<TextInputProps, 'style'> {
  label?: string;
  error?: string | null;
  icon?: FeatherName;
  /** Renders the eye toggle and manages secureTextEntry. */
  passwordToggle?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: TextInputProps['style'];
}

const GlassInput = forwardRef<TextInput, Props>(function GlassInput(
  {
    label,
    error,
    icon,
    passwordToggle = false,
    containerStyle,
    inputStyle,
    onFocus,
    onBlur,
    secureTextEntry,
    accessibilityLabel,
    ...rest
  },
  ref
) {
  const c = useColors();
  const g = useGlass();
  const { t } = useLanguage();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);

  const borderColor = error ? c.destructive : focused ? c.primary : g.fieldBorder;
  const secure = passwordToggle ? hidden : secureTextEntry;

  return (
    <View style={containerStyle}>
      {label ? <Text style={[styles.label, { color: c.text }]}>{label}</Text> : null}
      <View
        style={[
          styles.field,
          {
            backgroundColor: g.field,
            borderColor,
            borderWidth: focused || error ? 1.5 : 1,
          },
        ]}
      >
        {icon ? (
          <Feather
            name={icon}
            size={18}
            color={focused ? c.primary : c.mutedForeground}
            style={styles.icon}
          />
        ) : null}
        <TextInput
          ref={ref}
          style={[styles.input, { color: c.text }, inputStyle]}
          placeholderTextColor={c.mutedForeground}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          secureTextEntry={secure}
          accessibilityLabel={accessibilityLabel ?? label}
          {...rest}
        />
        {passwordToggle ? (
          <PressableScale
            onPress={() => setHidden((v) => !v)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={
              hidden ? t('login_a11y_show_password') : t('login_a11y_hide_password')
            }
          >
            <Feather name={hidden ? 'eye-off' : 'eye'} size={18} color={c.mutedForeground} />
          </PressableScale>
        ) : null}
      </View>
      {error ? (
        <View style={styles.errorRow}>
          <Feather name="alert-circle" size={13} color={c.destructive} />
          <Text style={[styles.errorText, { color: c.destructive }]}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
});

export default GlassInput;

const styles = StyleSheet.create({
  label: { fontFamily: 'Manrope_500Medium', fontSize: 13, marginBottom: 7 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  icon: { marginRight: 10 },
  input: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 15, paddingVertical: 12 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
  errorText: { fontFamily: 'Manrope_400Regular', fontSize: 12, flexShrink: 1 },
});
