import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useRole } from '@/context/RoleContext';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { authApi } from '@/services/api';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '@/config/contact';
import {
  SUPPORT_TOPICS,
  TOPIC_LABEL_KEYS,
  buildSupportTicketPayload,
  canSubmitSupportTicket,
  supportCounter,
  supportErrorKey,
  validateSupportMessage,
  type SupportTopic,
} from '@/lib/supportTicket';

/**
 * Item 19 — Contact Us for both roles.
 *
 * Tickets are stored by POST /api/v1/support/tickets (backend patch). Until the
 * branch is deployed the screen says so and still shows the static contact
 * details — no dead end. The screenshot is optional and uses the gallery.
 */
export default function ContactSupportScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { user } = useAuth();
  const { activeRole } = useRole();

  const [topic, setTopic] = useState<SupportTopic | null>(null);
  const [message, setMessage] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const name = `${user?.first_name ?? ''} ${user?.last_name ?? ''}`.trim();
  const email = user?.email ?? '';
  const messageError = useMemo(() => validateSupportMessage(message), [message]);
  const canSubmit = canSubmitSupportTicket({ topic, message, hasScreenshot: !!screenshot });

  const pickScreenshot = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t('support_title'), t('support_screenshot_perm'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.length) setScreenshot(result.assets[0].uri);
  };

  const submit = async () => {
    if (!canSubmit || !topic) {
      setShowErrors(true);
      return;
    }
    setSubmitting(true);
    try {
      let attachmentId: string | undefined;
      if (screenshot) {
        try {
          const { data } = await authApi.uploadSupportScreenshot({
            uri: screenshot,
            name: 'screenshot.jpg',
            mimeType: 'image/jpeg',
          });
          attachmentId = data?.attachment_id;
        } catch {
          // A screenshot that cannot be attached must not block the ticket.
        }
      }
      const payload = buildSupportTicketPayload({
        topic,
        message,
        role: activeRole,
        name,
        email,
        appVersion: Constants.expoConfig?.version ?? '',
      });
      const { data } = await authApi.createSupportTicket(payload);
      const id = data?.ticket_id ?? (data?.id != null ? String(data.id) : '');
      setTicketId(id || '—');
      setUnavailable(false);
    } catch (err: any) {
      if (err?.response?.status === 404 || err?.response?.status === 405) {
        setUnavailable(true);
      } else {
        Alert.alert(t('support_title'), t('support_err_submit'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('support_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAwareScrollViewCompat contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}>
        <Text style={[styles.label, { color: c.text }]}>{t('support_topic')}</Text>
        <View style={styles.chips}>
          {SUPPORT_TOPICS.map((value) => {
            const active = topic === value;
            return (
              <TouchableOpacity
                key={value}
                onPress={() => setTopic(value)}
                style={[
                  styles.chip,
                  { borderColor: active ? c.primary : c.border, backgroundColor: active ? c.primary : c.card },
                ]}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, { color: active ? c.primaryForeground : c.text }]}>
                  {t(TOPIC_LABEL_KEYS[value] as any)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {showErrors && !topic ? <Text style={[styles.err, { color: c.destructive }]}>{t('support_err_topic')}</Text> : null}

        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: c.text }]}>{t('support_message')}</Text>
          <Text style={[styles.counter, { color: c.mutedForeground }]}>{supportCounter(message)}</Text>
        </View>
        <TextInput
          value={message}
          onChangeText={setMessage}
          multiline
          placeholder={t('support_message_placeholder')}
          placeholderTextColor={c.mutedForeground}
          style={[
            styles.input,
            { backgroundColor: c.card, borderColor: showErrors && messageError ? c.destructive : c.border, color: c.text },
          ]}
          textAlignVertical="top"
          maxLength={2000}
        />
        {showErrors && messageError ? (
          <Text style={[styles.err, { color: c.destructive }]}>{t(supportErrorKey(messageError) as any)}</Text>
        ) : null}

        <Text style={[styles.label, { color: c.text }]}>{t('support_screenshot')}</Text>
        {screenshot ? (
          <View style={styles.shotWrap}>
            <Image source={{ uri: screenshot }} style={styles.shot} />
            <TouchableOpacity onPress={() => setScreenshot(null)} style={styles.shotRemove}>
              <Feather name="x" size={16} color="#FFF" />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={[styles.attach, { borderColor: c.border }]} onPress={() => void pickScreenshot()}>
            <Feather name="image" size={18} color={c.primary} />
            <Text style={[styles.attachText, { color: c.text }]}>{t('support_add_screenshot')}</Text>
          </TouchableOpacity>
        )}

        <View style={[styles.prefill, { borderColor: c.border, backgroundColor: c.card }]}>
          <Text style={[styles.prefillText, { color: c.mutedForeground }]}>{`${name} · ${email}`}</Text>
        </View>

        <TouchableOpacity
          style={[styles.submit, { backgroundColor: canSubmit ? c.primary : c.muted }]}
          onPress={() => void submit()}
          disabled={submitting || !canSubmit}
        >
          {submitting ? (
            <ActivityIndicator color={c.primaryForeground} />
          ) : (
            <Text style={[styles.submitText, { color: canSubmit ? c.primaryForeground : c.mutedForeground }]}>
              {t('support_submit')}
            </Text>
          )}
        </TouchableOpacity>

        {unavailable ? (
          <View style={[styles.note, { backgroundColor: c.muted, borderColor: c.border }]}>
            <Text style={[styles.noteText, { color: c.text }]}>{t('support_unavailable')}</Text>
          </View>
        ) : null}

        <View style={[styles.contactCard, { borderColor: c.border, backgroundColor: c.card }]}>
          <Text style={[styles.contactTitle, { color: c.mutedForeground }]}>{t('support_contact_details')}</Text>
          <TouchableOpacity onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>
            <Text style={[styles.contactValue, { color: c.primary }]}>{SUPPORT_EMAIL}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void Linking.openURL(`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`)}>
            <Text style={[styles.contactValue, { color: c.primary }]}>{SUPPORT_PHONE}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAwareScrollViewCompat>

      <Modal visible={ticketId !== null} transparent animationType="fade" onRequestClose={() => setTicketId(null)}>
        <Pressable style={styles.backdrop} onPress={() => setTicketId(null)}>
          <View style={[styles.sheet, { backgroundColor: c.card }]}>
            <View style={[styles.badge, { backgroundColor: c.successLight }]}>
              <Feather name="check" size={24} color={c.success} />
            </View>
            <Text style={[styles.sheetTitle, { color: c.text }]}>{t('support_sent_title')}</Text>
            <Text style={[styles.sheetText, { color: c.mutedForeground }]}>
              {t('support_sent_ticket', { id: ticketId ?? '—' })}
            </Text>
            <TouchableOpacity style={[styles.submit, { backgroundColor: c.primary }]} onPress={() => { setTicketId(null); router.back(); }}>
              <Text style={[styles.submitText, { color: c.primaryForeground }]}>{t('pay_ok')}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 18 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, marginTop: 6, marginBottom: 8 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  counter: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontFamily: 'Manrope_500Medium', fontSize: 13 },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 140, fontFamily: 'Manrope_400Regular', fontSize: 14 },
  err: { fontFamily: 'Manrope_500Medium', fontSize: 11, marginTop: 4 },
  attach: { borderWidth: 1, borderRadius: 12, borderStyle: 'dashed', paddingVertical: 14, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 },
  attachText: { fontFamily: 'Manrope_500Medium', fontSize: 13 },
  shotWrap: { position: 'relative', alignSelf: 'flex-start' },
  shot: { width: 120, height: 120, borderRadius: 12 },
  shotRemove: { position: 'absolute', top: -6, right: -6, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' },
  prefill: { borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 14 },
  prefillText: { fontFamily: 'Manrope_400Regular', fontSize: 12 },
  submit: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
  submitText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  note: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 14 },
  noteText: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 18 },
  contactCard: { borderWidth: 1, borderRadius: 14, padding: 16, marginTop: 20, gap: 6 },
  contactTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6 },
  contactValue: { fontFamily: 'Manrope_500Medium', fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', paddingHorizontal: 24 },
  sheet: { borderRadius: 18, padding: 22, gap: 12, alignItems: 'center' },
  badge: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  sheetTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18, textAlign: 'center' },
  sheetText: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
