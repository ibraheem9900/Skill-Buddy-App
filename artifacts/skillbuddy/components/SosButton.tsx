import React, { useState } from 'react';
import { Alert, Linking, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { EMERGENCY_NUMBER, dialFailureMessage, emergencyConfirmMessage, emergencyDialUrl } from '@/lib/sos';

/**
 * Items 13/14 — the red SOS control used on the Safety screen and at the top
 * of the Main Menu. Tapping NEVER dials: a fade-in confirmation appears and
 * only "Call 112" opens the dialer (`tel:112`). Failures are friendly.
 */
export default function SosButton({ compact = false }: { compact?: boolean }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const copy = emergencyConfirmMessage(t);

  const dial = async () => {
    setOpen(false);
    try {
      const supported = await Linking.canOpenURL(emergencyDialUrl());
      if (!supported) {
        Alert.alert(copy.title, dialFailureMessage(t));
        return;
      }
      await Linking.openURL(emergencyDialUrl());
    } catch {
      Alert.alert(copy.title, dialFailureMessage(t));
    }
  };

  return (
    <>
      <TouchableOpacity
        style={[
          compact ? styles.compact : styles.button,
          { backgroundColor: c.destructive, borderColor: '#FFFFFF' },
        ]}
        onPress={() => setOpen(true)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`${t('sos_title')} — ${t('sos_a11y', { number: EMERGENCY_NUMBER })}`}
        accessibilityHint={t('sos_a11y_hint')}
      >
        <Feather name="alert-triangle" size={compact ? 16 : 20} color="#FFFFFF" />
        <Text style={[compact ? styles.compactText : styles.text, { color: '#FFFFFF' }]}>
          {t('sos_title')}
        </Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: c.card }]} onPress={() => {}}>
            <View style={[styles.icon, { backgroundColor: c.destructiveLight }]}>
              <Feather name="phone-call" size={22} color={c.destructive} />
            </View>
            <Text style={[styles.title, { color: c.text }]}>{copy.title}</Text>
            <Text style={[styles.message, { color: c.mutedForeground }]}>{copy.message}</Text>
            <TouchableOpacity style={[styles.call, { backgroundColor: c.destructive }]} onPress={() => void dial()}>
              <Text style={styles.callText}>{copy.confirmLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.cancel, { borderColor: c.border }]} onPress={() => setOpen(false)}>
              <Text style={[styles.cancelText, { color: c.text }]}>{copy.cancelLabel}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 2,
    paddingVertical: 14,
    minHeight: 52,
    paddingHorizontal: 20,
  },
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 2,
    paddingVertical: 8,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  text: { fontFamily: 'Manrope_700Bold', fontSize: 16 },
  compactText: { fontFamily: 'Manrope_700Bold', fontSize: 13 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', paddingHorizontal: 24 },
  sheet: { borderRadius: 18, padding: 22, gap: 12, alignItems: 'stretch' },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 18, textAlign: 'center' },
  message: { fontFamily: 'Manrope_400Regular', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  call: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  callText: { color: '#FFF', fontFamily: 'Manrope_700Bold', fontSize: 15 },
  cancel: { borderWidth: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  cancelText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
});
