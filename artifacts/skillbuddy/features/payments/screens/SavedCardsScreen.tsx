/**
 * SavedCardsScreen — Profile/Settings → Payment methods.
 *
 * The account's cards, with add / delete / set default, all through the same
 * service. Only brand + last four are ever displayed.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAppAlert } from '@/context/AlertModalContext';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import InlineLoader from '@/components/InlineLoader';
import PayMethodRow from '../components/PayMethodRow';
import * as payments from '../services/paymentsService';
import type { SavedCard } from '../types';
import { describeCard } from '@/lib/cardDisplay';

export default function SavedCardsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const showAlert = useAppAlert();

  const [cards, setCards] = useState<SavedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const rows = await payments.getSavedCards();
    setCards(rows);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const remove = useCallback(
    (card: SavedCard) => {
      showAlert({
        title: t('pay_cards_delete'),
        // THE shared description (brand + masked + expiry), never ad-hoc.
        message: describeCard({ brand: card.brand, last4: card.last4 }),
        icon: 'trash-2',
        buttons: [
          {
            text: t('pay_cards_delete'),
            style: 'destructive',
            onPress: () => {
              setBusyId(card.id);
              void payments.deleteCard(card.id).then(() => {
                setBusyId(null);
                void load();
              });
            },
          },
          { text: t('pay_cancel'), style: 'cancel' },
        ],
      });
    },
    [showAlert, t, load]
  );

  const makeDefault = useCallback(
    (card: SavedCard) => {
      if (card.isDefault) return;
      setBusyId(card.id);
      void payments.setDefaultCard(card.id).then(() => {
        setBusyId(null);
        void load();
      });
    },
    [load]
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
          {t('pay_cards_title')}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAwareScrollViewCompat contentContainerStyle={styles.content} bottomOffset={16}>
        {loading ? (
          <View style={styles.center}>
            <InlineLoader />
          </View>
        ) : cards.length === 0 ? (
          <View style={[styles.empty, { borderColor: c.border, backgroundColor: c.card }]}>
            <Feather name="credit-card" size={22} color={c.mutedForeground} />
            <Text style={[styles.emptyText, { color: c.mutedForeground }]}>
              {t('pay_cards_empty')}
            </Text>
          </View>
        ) : (
          cards.map((card) => (
            <View key={card.id} style={styles.cardBlock}>
              <PayMethodRow
                label={describeCard({ brand: card.brand, last4: card.last4 })}
                maskedCard={{
                  brand: card.brand,
                  last4: card.last4,
                  expiry: `${String(card.expiryMonth).padStart(2, '0')}/${String(card.expiryYear)}`,
                }}
                sublabel={`${t('pay_method_expires', {
                  month: String(card.expiryMonth).padStart(2, '0'),
                  year: String(card.expiryYear).slice(-2),
                })}${card.isDefault ? ` · ${t('pay_method_default')}` : ''}`}
                selected={card.isDefault}
                onPress={() => makeDefault(card)}
              />
              <View style={styles.cardActions}>
                <TouchableOpacity
                  style={styles.action}
                  onPress={() => makeDefault(card)}
                  disabled={card.isDefault || busyId === card.id}
                  activeOpacity={0.8}
                >
                  <Feather
                    name="check-circle"
                    size={13}
                    color={card.isDefault ? c.mutedForeground : c.primary}
                  />
                  <Text
                    style={[
                      styles.actionText,
                      { color: card.isDefault ? c.mutedForeground : c.primary },
                    ]}
                  >
                    {card.isDefault ? t('pay_method_default') : t('pay_cards_set_default')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.action}
                  onPress={() => remove(card)}
                  disabled={busyId === card.id}
                  activeOpacity={0.8}
                >
                  <Feather name="trash-2" size={13} color={c.destructive} />
                  <Text style={[styles.actionText, { color: c.destructive }]}>
                    {t('pay_cards_delete')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}

        <TouchableOpacity
          style={[styles.add, { borderColor: c.primary }]}
          onPress={() => router.push('/payment/add-card?mode=save' as any)}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Feather name="plus" size={15} color={c.primary} />
          <Text style={[styles.addText, { color: c.primary }]}>{t('pay_cards_add')}</Text>
        </TouchableOpacity>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 17 },
  headerSpacer: { width: 40 },
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  center: { paddingVertical: 40, alignItems: 'center' },
  empty: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: { fontFamily: 'Manrope_500Medium', fontSize: 12.5 },
  cardBlock: { gap: 6 },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, paddingHorizontal: 4 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionText: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    borderStyle: 'dashed',
    paddingVertical: 13,
    marginTop: 4,
  },
  addText: { fontFamily: 'Manrope_700Bold', fontSize: 13 },
});
