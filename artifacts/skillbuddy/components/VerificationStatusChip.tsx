import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import {
  reuploadDocumentLabels,
  verificationSheetBody,
  verificationView,
} from '@/lib/verification';
import { SUPPORT_EMAIL } from '@/config/contact';

/**
 * Item 9 — the pill next to the avatar. One component for both roles; the
 * caller passes THAT role's status. Fade-in sheet only (no slide), theme-aware,
 * and it never invents a reason or a document list.
 */
export default function VerificationStatusChip({
  status,
  reason,
  reupload,
  loading = false,
}: {
  status: unknown;
  reason?: string | null;
  reupload?: string[] | null;
  loading?: boolean;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const view = verificationView(status);

  const tone = view.tone === 'success' ? c.success : view.tone === 'destructive' ? c.destructive : c.warning;
  const toneBg =
    view.tone === 'success'
      ? c.successLight
      : view.tone === 'destructive'
        ? c.destructiveLight
        : '#FFF6E8';

  const body = verificationSheetBody(view, reason);
  const docs = reuploadDocumentLabels(reupload);

  const primaryAction = () => {
    setOpen(false);
    if (view.action === 'reupload') {
      router.push('/profile/documents' as any);
    } else if (view.action === 'support') {
      router.push('/profile/contact-support' as any);
    }
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={`${t(view.labelKey as any)}. ${t('vstatus_open_hint')}`}
        style={[styles.chip, { backgroundColor: 'rgba(255,255,255,0.95)', borderColor: tone }]}
      >
        <View style={[styles.dot, { backgroundColor: tone }]} />
        <Text style={[styles.label, { color: tone }]} numberOfLines={1}>
          {loading ? t('vstatus_loading') : t(view.labelKey as any)}
        </Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: c.card }]} onPress={() => {}}>
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: c.text }]}>{t(view.labelKey as any)}</Text>
              <Feather name="x" size={18} color={c.mutedForeground} onPress={() => setOpen(false)} />
            </View>
            <Text style={[styles.sheetText, { color: c.text }]}>{t(view.meaningKey as any)}</Text>

            {body.showReason ? (
              <View style={[styles.block, { backgroundColor: c.muted, borderColor: c.border }]}>
                <Text style={[styles.blockTitle, { color: c.mutedForeground }]}>{t('vstatus_reason')}</Text>
                <Text style={[styles.sheetText, { color: c.text }]}>{body.reason}</Text>
              </View>
            ) : null}

            {docs.length > 0 ? (
              <View style={[styles.block, { backgroundColor: c.muted, borderColor: c.border }]}>
                <Text style={[styles.blockTitle, { color: c.mutedForeground }]}>{t('vstatus_reupload_list')}</Text>
                {docs.map((doc) => (
                  <Text key={doc} style={[styles.sheetText, { color: c.text }]}>
                    {`• ${doc}`}
                  </Text>
                ))}
              </View>
            ) : null}

            {view.action ? (
              <TouchableOpacity style={[styles.primary, { backgroundColor: c.primary }]} onPress={primaryAction}>
                <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
                  {view.action === 'reupload' ? t('vstatus_action_reupload') : t('vstatus_action_support')}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={[styles.secondary, { borderColor: c.border }]} onPress={() => setOpen(false)}>
                <Text style={[styles.primaryText, { color: c.text }]}>{t('action_close')}</Text>
              </TouchableOpacity>
            )}

            {view.action === 'support' ? (
              <Text style={[styles.contact, { color: c.mutedForeground }]} selectable>
                {SUPPORT_EMAIL}
              </Text>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 8,
    maxWidth: 220,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', paddingHorizontal: 24 },
  sheet: { borderRadius: 18, padding: 20, gap: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontFamily: 'Manrope_700Bold', fontSize: 17 },
  sheetText: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19 },
  block: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  blockTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6 },
  primary: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  secondary: { borderWidth: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  primaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  contact: { fontFamily: 'Manrope_400Regular', fontSize: 12, textAlign: 'center' },
});
