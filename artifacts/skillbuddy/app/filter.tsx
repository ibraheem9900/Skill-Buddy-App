/**
 * Filter screen — opens as a transparent-modal bottom sheet.
 * The top area is a dimmed backdrop (tapping it dismisses).
 * The bottom panel slides up with rounded top corners, drag-to-dismiss, and real filter state.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather, MaterialIcons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useServiceFilters, DEFAULT_FILTERS } from '@/context/FilterContext';
import useCategories from '@/hooks/useCategories';
import RangeSlider from '@/components/RangeSlider';
import { formatEuroAmount } from '@/lib/pricePoints';

const { height: SCREEN_H } = Dimensions.get('window');
const SHEET_HEIGHT = Math.round(SCREEN_H * 0.72);

const RATINGS = [
  { labelKey: 'filter_rating_45', stars: 4.5 },
  { labelKey: 'filter_rating_40', stars: 4.0 },
  { labelKey: 'filter_rating_35', stars: 3.5 },
  { labelKey: 'filter_rating_30', stars: 3.0 },
];

const TODAY = new Date();
const DATES = Array.from({ length: 7 }, (_, i) => {
  const d = new Date(TODAY);
  d.setDate(TODAY.getDate() + i);
  return {
    key: i === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' }),
    sub: d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' }),
  };
});

export default function FilterScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  // Category tabs come from the LIVE API (GET /api/v1/categories) — the
  // curated local list was removed with the mock data; while the backend is
  // unseeded the tabs row simply shows only "All".
  const {
    status: catStatus,
    categories: serverCategories,
    load: loadCategories,
    refresh: refreshCategories,
  } = useCategories();

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const catName = (id: string) =>
    serverCategories?.find((cat) => String(cat.id) === id)?.name ?? id;

  // ── Filter state ──────────────────────────────────────────────────────────
  const { filters, setFilters, resetFilters: resetContextFilters } = useServiceFilters();
  const ALL = '__all__';
  const initialCatId = filters.categoryId ?? ALL;
  const [selectedCat, setSelectedCat] = useState(initialCatId);
  const [selectedRating, setSelectedRating] = useState<number | null>(filters.minRating);
  const [selectedDate, setSelectedDate] = useState<string | null>(filters.date);
  const [minPrice, setMinPrice] = useState(filters.minPrice);
  const [maxPrice, setMaxPrice] = useState(filters.maxPrice);

  const catTabs = [ALL, ...(serverCategories ?? []).slice(0, 6).map((cat) => String(cat.id))];

  // ── Drag-to-dismiss ───────────────────────────────────────────────────────
  const translateY = useRef(new Animated.Value(0)).current;
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5 && g.dy > 0,
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 80 || g.vy > 0.5) {
          Animated.timing(translateY, { toValue: SHEET_HEIGHT, duration: 220, useNativeDriver: true }).start(() => router.back());
        } else {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    })
  ).current;

  const dismiss = useCallback(() => {
    Animated.timing(translateY, { toValue: SHEET_HEIGHT, duration: 200, useNativeDriver: true }).start(() => router.back());
  }, []);

  const resetFilters = () => {
    setSelectedCat(ALL);
    setSelectedRating(null);
    setSelectedDate(null);
    setMinPrice(DEFAULT_FILTERS.minPrice);
    setMaxPrice(DEFAULT_FILTERS.maxPrice);
    resetContextFilters();
  };

  const applyFilters = () => {
    const categoryId = selectedCat === ALL ? null : selectedCat;
    setFilters({
      categoryId,
      minPrice,
      maxPrice,
      minRating: selectedRating,
      date: selectedDate,
    });
    dismiss();
  };

  return (
    <View style={styles.root}>
      {/* Dimmed backdrop */}
      <TouchableWithoutFeedback onPress={dismiss}>
        <View style={styles.backdrop} />
      </TouchableWithoutFeedback>

      {/* Sheet */}
      <Animated.View
        style={[
          styles.sheet,
          { backgroundColor: c.card, paddingBottom: insets.bottom + 16, transform: [{ translateY }] },
        ]}
      >
        {/* Drag handle */}
        <View {...panResponder.panHandlers} style={styles.handleArea}>
          <View style={[styles.handle, { backgroundColor: c.border }]} />
        </View>

        {/* Header row */}
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: c.text }]}>{t('services_filter')}</Text>
          <TouchableOpacity onPress={dismiss} style={[styles.closeBtn, { backgroundColor: c.muted }]}>
            <Feather name="x" size={18} color={c.text} />
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
          {/* Category */}
          <Text style={[styles.sectionLabel, { color: c.text }]}>{t('filter_category')}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
          >
            {catTabs.map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[
                  styles.catTab,
                  { borderColor: c.border, backgroundColor: c.muted },
                  selectedCat === cat && { backgroundColor: c.primary, borderColor: c.primary },
                ]}
                onPress={() => setSelectedCat(cat)}
              >
                <Text style={[styles.catTabText, { color: c.mutedForeground }, selectedCat === cat && { color: '#FFF' }]}>
                  {cat === ALL ? t('services_all') : catName(cat)}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Category load failure — strict API, so a failed fetch is stated
              instead of silently showing only the "All" tab. */}
          {catStatus === 'error' && serverCategories == null && (
            <TouchableOpacity
              style={[styles.catErrorRow, { borderColor: c.destructive }]}
              onPress={() => void refreshCategories()}
              activeOpacity={0.8}
            >
              <Feather name="wifi-off" size={14} color={c.destructive} />
              <Text style={[styles.catErrorText, { color: c.destructive }]}>{t('cats_error')}</Text>
              <Text style={[styles.catErrorRetry, { color: c.primary }]}>{t('cats_retry')}</Text>
            </TouchableOpacity>
          )}

          {/* Price Range */}
          <Text style={[styles.sectionLabel, { color: c.text }]}>{t('filter_price_range')}</Text>
          <View style={styles.priceRow}>
            <View style={[styles.priceBox, { borderColor: c.border, backgroundColor: c.muted }]}>
              <Text style={[styles.priceBoxLabel, { color: c.mutedForeground }]}>{t('filter_min')}</Text>
              <Text style={[styles.priceBoxValue, { color: c.text }]}>
                {formatEuroAmount(minPrice)}
              </Text>
            </View>
            <RangeSlider
              min={0}
              max={400}
              valueMin={minPrice}
              valueMax={maxPrice}
              onChange={(lo, hi) => {
                setMinPrice(lo);
                setMaxPrice(hi);
              }}
            />
            <View style={[styles.priceBox, { borderColor: c.border, backgroundColor: c.muted }]}>
              <Text style={[styles.priceBoxLabel, { color: c.mutedForeground }]}>{t('filter_max')}</Text>
              <Text style={[styles.priceBoxValue, { color: c.text }]}>
                {formatEuroAmount(maxPrice)}
              </Text>
            </View>
          </View>

          {/* Reviews */}
          <Text style={[styles.sectionLabel, { color: c.text }]}>{t('filter_min_rating')}</Text>
          <View style={{ paddingHorizontal: 20, gap: 12 }}>
            {RATINGS.map((r) => (
              <TouchableOpacity
                key={r.stars}
                style={styles.ratingRow}
                onPress={() => setSelectedRating(selectedRating === r.stars ? null : r.stars)}
                activeOpacity={0.7}
              >
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <MaterialIcons key={i} name="star" size={14} color={i <= Math.floor(r.stars) ? '#FFB800' : c.border} />
                  ))}
                </View>
                <Text style={[styles.ratingLabel, { color: c.text }]}>{t(r.labelKey as any)}</Text>
                <View
                  style={[
                    styles.radio,
                    { borderColor: c.border },
                    selectedRating === r.stars && { borderColor: c.primary },
                  ]}
                >
                  {selectedRating === r.stars && (
                    <View style={[styles.radioFill, { backgroundColor: c.primary }]} />
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {/* Available Date */}
          <Text style={[styles.sectionLabel, { color: c.text }]}>{t('filter_available_date')}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}
          >
            {DATES.map((d) => (
              <TouchableOpacity
                key={d.key}
                style={[
                  styles.dateTab,
                  { borderColor: c.border, backgroundColor: c.muted },
                  selectedDate === d.key && { backgroundColor: c.primary, borderColor: c.primary },
                ]}
                onPress={() => setSelectedDate(selectedDate === d.key ? null : d.key)}
              >
                <Text style={[styles.dateDay, { color: c.mutedForeground }, selectedDate === d.key && { color: '#FFF' }]}>
                  {d.key === 'Today' ? t('filter_today') : d.key}
                </Text>
                <Text style={[styles.dateNum, { color: c.text }, selectedDate === d.key && { color: '#FFF' }]}>
                  {d.sub}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </ScrollView>

        {/* Bottom buttons */}
        <View style={[styles.bottomRow, { borderTopColor: c.border }]}>
          <TouchableOpacity
            style={[styles.resetBtn, { borderColor: c.primary }]}
            onPress={resetFilters}
          >
            <Text style={[styles.resetText, { color: c.primary }]}>{t('action_reset')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.applyBtn, { backgroundColor: c.primary }]}
            onPress={applyFilters}
          >
            <Text style={styles.applyText}>{t('action_apply')}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    height: SHEET_HEIGHT,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  handleArea: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 4,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 14,
    paddingHorizontal: 20,
    marginTop: 18,
    marginBottom: 10,
  },
  catTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  catTabText: { fontFamily: 'Manrope_500Medium', fontSize: 13 },
  catErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: 20,
    marginTop: 10,
  },
  catErrorText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 12 },
  catErrorRetry: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 10,
  },
  priceBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    minWidth: 62,
  },
  priceBoxLabel: { fontFamily: 'Manrope_400Regular', fontSize: 10 },
  priceBoxValue: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  sliderTrack: { flex: 1, height: 4, borderRadius: 2 },
  sliderFill: { position: 'absolute', left: '10%', right: '10%', height: '100%', borderRadius: 2 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  starsRow: { flexDirection: 'row', gap: 2 },
  ratingLabel: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 14 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioFill: { width: 10, height: 10, borderRadius: 5 },
  dateTab: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    minWidth: 64,
  },
  dateDay: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  dateNum: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, marginTop: 2 },
  bottomRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  resetBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 28,
    paddingVertical: 14,
    alignItems: 'center',
  },
  resetText: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  applyBtn: { flex: 1, borderRadius: 28, paddingVertical: 14, alignItems: 'center' },
  applyText: { fontFamily: 'Manrope_600SemiBold', fontSize: 15, color: '#FFF' },
});
