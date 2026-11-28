import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import VerificationStatusChip from '@/components/VerificationStatusChip';
import useKycStatus from '@/hooks/useKycStatus';
import { useRole } from '@/context/RoleContext';
import { DOCUMENT_TYPES, type DocumentState } from '@/lib/requiredDocuments';

/**
 * Documents (client: Personal Information → Documents; pilot: Professional
 * Info → Documents).
 *
 * Item 3/4: capture is LIVE CAMERA only — these rows open /kyc/capture-permit
 * and /kyc/capture-face. No gallery or file picker is offered for identity
 * documents. Statuses come from the verification endpoint; until it is deployed
 * the rows honestly show "Not submitted" and an upload switches them to
 * "Pending review" locally.
 */

const LABEL_KEYS: Record<DocumentState, TranslationKey> = {
  missing: 'documents_not_submitted',
  pending: 'documents_pending',
  approved: 'documents_verified',
  rejected: 'documents_rejected',
};

function statusOf(entries: { type: string; status?: string | null }[], type: string): DocumentState {
  const entry = entries.find((item) => item.type === type);
  const value = (entry?.status ?? '').toLowerCase();
  if (value === 'approved' || value === 'verified') return 'approved';
  if (value === 'pending' || value === 'submitted' || value === 'in_review') return 'pending';
  if (value === 'rejected' || value === 'reupload') return 'rejected';
  return 'missing';
}

function DocRow({
  titleKey,
  icon,
  status,
  actionKey,
  onPress,
  note,
}: {
  titleKey: TranslationKey;
  icon: keyof typeof Feather.glyphMap;
  status: DocumentState;
  actionKey: TranslationKey;
  onPress: () => void;
  note?: string;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const tone =
    status === 'approved' ? c.success : status === 'pending' ? c.warning : status === 'rejected' ? c.destructive : c.mutedForeground;
  const toneBg =
    status === 'approved' ? c.successLight : status === 'pending' ? '#FFF6E8' : status === 'rejected' ? c.destructiveLight : c.muted;

  return (
    <View style={[styles.docCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={[styles.docIcon, { backgroundColor: c.accent }]}>
        <Feather name={icon} size={18} color={c.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.docTitle, { color: c.text }]}>{t(titleKey)}</Text>
        <View style={[styles.statusChip, { backgroundColor: toneBg }]}>
          <Feather
            name={status === 'approved' ? 'check-circle' : status === 'pending' ? 'clock' : status === 'rejected' ? 'alert-circle' : 'upload-cloud'}
            size={11}
            color={tone}
          />
          <Text style={[styles.statusText, { color: tone }]}>{t(LABEL_KEYS[status])}</Text>
        </View>
        {note ? <Text style={[styles.previewNote, { color: c.mutedForeground }]}>{note}</Text> : null}
      </View>
      <TouchableOpacity style={[styles.docAction, { borderColor: c.border }]} onPress={onPress}>
        <Text style={[styles.docActionText, { color: c.text }]}>{t(actionKey)}</Text>
      </TouchableOpacity>
    </View>
  );
}

export function DocumentsSection() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const { activeRole } = useRole();
  const kyc = useKycStatus(activeRole);

  const permitFront = statusOf(kyc.documents, DOCUMENT_TYPES.residencePermitFront);
  const permitBack = statusOf(kyc.documents, DOCUMENT_TYPES.residencePermitBack);
  const face = statusOf(kyc.documents, DOCUMENT_TYPES.faceVideo);
  const permitStatus: DocumentState =
    permitFront === 'approved' && permitBack === 'approved'
      ? 'approved'
      : permitFront === 'rejected' || permitBack === 'rejected'
        ? 'rejected'
        : permitFront === 'pending' || permitBack === 'pending'
          ? 'pending'
          : 'missing';

  return (
    <View style={{ padding: 20 }}>
      <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('documents_hint')}</Text>

      <View style={styles.chipRow}>
        <VerificationStatusChip status={kyc.status} reason={kyc.reason} reupload={kyc.reupload} loading={kyc.loading} />
      </View>

      <DocRow
        titleKey="documents_residence"
        icon="credit-card"
        status={permitStatus}
        actionKey={permitStatus === 'missing' ? 'documents_start' : 'documents_reupload'}
        onPress={() => router.push('/kyc/capture-permit' as any)}
        note={t('documents_rp_camera_note')}
      />
      <DocRow
        titleKey="documents_face"
        icon="video"
        status={face}
        actionKey={face === 'missing' ? 'documents_fv_record' : 'documents_reupload'}
        onPress={() => router.push('/kyc/capture-face' as any)}
        note={t('documents_fv_camera_note')}
      />

      {kyc.reupload.length > 0 ? (
        <View style={[styles.alert, { backgroundColor: c.destructiveLight, borderColor: c.destructive }]}>
          <Feather name="alert-circle" size={14} color={c.destructive} />
          <Text style={[styles.alertText, { color: c.destructive }]}>
            {`${t('vstatus_reupload_list')}: ${kyc.reupload.join(', ')}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export default function DocumentsScreen() {
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('documents_title')}</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false}>
        <DocumentsSection />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19, marginBottom: 12 },
  chipRow: { flexDirection: 'row', marginBottom: 14 },
  docCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  docIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  docTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginBottom: 6 },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusText: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
  previewNote: { fontFamily: 'Manrope_400Regular', fontSize: 10, marginTop: 6, lineHeight: 14 },
  docAction: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 70, alignItems: 'center' },
  docActionText: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  alert: { flexDirection: 'row', gap: 8, borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 4, alignItems: 'flex-start' },
  alertText: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 12, lineHeight: 17 },
});
