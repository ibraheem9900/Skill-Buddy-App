import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import BackButton from '@/components/BackButton';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import ServerServiceRow from '@/components/ServerServiceRow';
import useServices from '@/hooks/useServices';
import useCategories from '@/hooks/useCategories';
import type { CategoryResponse, ServiceListItem } from '@/types';
import { isCapabilityEnabled } from '@/lib/capabilities';

// ─── Suggestion types ────────────────────────────────────────────────────────
type SuggestionKind = 'service' | 'category';
interface Suggestion {
  id: string;
  label: string;
  sublabel?: string;
  kind: SuggestionKind;
}

/**
 * Suggestions are built from the LIVE API catalogs (GET /api/v1/categories +
 * GET /api/v1/services) — the local fixture categories/subservices/services
 * were removed with the mock data. The old 'subservice' kind is gone: the
 * API has no subservice concept (those rows were local fixtures only).
 */
function buildSuggestions(
  q: string,
  categories: CategoryResponse[],
  services: ServiceListItem[],
): Suggestion[] {
  if (!q.trim()) return [];
  const lq = q.toLowerCase();
  const results: Suggestion[] = [];

  categories.forEach((c) => {
    if (c.name.toLowerCase().includes(lq)) {
      results.push({ id: `cat_${c.id}`, label: c.name, sublabel: 'Category', kind: 'category' });
    }
  });

  services.forEach((s) => {
    if (
      (s.title ?? '').toLowerCase().includes(lq) ||
      (s.category_name ?? '').toLowerCase().includes(lq) ||
      (s.description ?? '').toLowerCase().includes(lq)
    ) {
      results.push({
        id: `svc_${s.id}`,
        label: s.title ?? '',
        sublabel: s.category_name ?? undefined,
        kind: 'service',
      });
    }
  });

  return results.slice(0, 8);
}

const kindIcon: Record<SuggestionKind, string> = {
  service: 'briefcase',
  category: 'grid',
};

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const inputRef = useRef<TextInput>(null);

  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const TAB_HEIGHT = Platform.OS === 'web' ? 84 : 60;

  // Search over the LIVE API catalogs (fetched once per session).
  const { status: svcStatus, services: serverServices, load: loadServices, refresh: refreshServices } = useServices();
  const { categories: serverCategories, load: loadCategories } = useCategories();

  useEffect(() => {
    void loadServices();
    void loadCategories();
  }, [loadServices, loadCategories]);

  // Live filtering results — client-side over the server list (the endpoint
  // declares no query parameters to send).
  const lq = query.trim().toLowerCase();
  const filtered = (serverServices ?? []).filter(
    (s) =>
      !lq ||
      (s.title ?? '').toLowerCase().includes(lq) ||
      (s.category_name ?? '').toLowerCase().includes(lq) ||
      (s.description ?? '').toLowerCase().includes(lq)
  );

  // Update suggestions on every keystroke
  useEffect(() => {
    if (!submitted && query.length > 0) {
      setSuggestions(buildSuggestions(query, serverCategories ?? [], serverServices ?? []));
    } else {
      setSuggestions([]);
    }
  }, [query, submitted, serverCategories, serverServices]);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 300);
  }, []);

  const handleQueryChange = (text: string) => {
    setQuery(text);
    if (submitted) setSubmitted(false);
  };

  const handleSubmit = () => {
    setSubmitted(true);
    setSuggestions([]);
    Keyboard.dismiss();
  };

  const handleSuggestionTap = (s: Suggestion) => {
    setSubmitted(true);
    setSuggestions([]);
    Keyboard.dismiss();
    if (s.kind === 'category') {
      const catId = s.id.replace('cat_', '');
      // Task 4: a category applies the Services filter instead of opening the
      // retired standalone category page.
      router.navigate({
        pathname: '/(tabs)/services',
        params: { categoryId: catId, ts: String(Date.now()) },
      } as any);
    } else {
      const svcId = s.id.replace('svc_', '');
      router.push(`/service/${svcId}` as any);
    }
  };

  const showSuggestions = suggestions.length > 0 && !submitted;
  const showResults = submitted || (query.length > 0 && !showSuggestions);

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      {/* Search Header */}
      <View style={[styles.searchHeader, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <View style={[styles.searchBar, { backgroundColor: c.input }]}>
          <Feather name="search" size={18} color={c.primary} />
          <TextInput
            ref={inputRef}
            style={[styles.searchInput, { color: c.text }]}
            value={query}
            onChangeText={handleQueryChange}
            onSubmitEditing={handleSubmit}
            placeholder={t('search_placeholder_full')}
            placeholderTextColor={c.mutedForeground}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => { setQuery(''); setSubmitted(false); }}>
              <View style={[styles.clearBtn, { backgroundColor: c.primaryLight }]}>
                <Feather name="x" size={14} color={c.primary} />
              </View>
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity onPress={() => router.push('/filter')}>
          <Feather name="sliders" size={20} color={c.text} />
        </TouchableOpacity>
      </View>

      {/* Auto-suggest dropdown */}
      {showSuggestions && (
        <View style={[styles.suggestBox, { backgroundColor: c.card, borderColor: c.border }]}>
          {suggestions.map((s, i) => (
            <TouchableOpacity
              key={s.id}
              style={[styles.suggestRow, i < suggestions.length - 1 && { borderBottomColor: c.border, borderBottomWidth: 1 }]}
              onPress={() => handleSuggestionTap(s)}
              activeOpacity={0.75}
            >
              <View style={[styles.suggestIcon, { backgroundColor: c.primaryLight }]}>
                <Feather name={kindIcon[s.kind] as any} size={14} color={c.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.suggestLabel, { color: c.text }]} numberOfLines={1}>
                  {s.label}
                </Text>
                {s.sublabel && (
                  <Text style={[styles.suggestSub, { color: c.mutedForeground }]} numberOfLines={1}>
                    {s.sublabel === 'Category' ? t('search_category_label') : s.sublabel}
                  </Text>
                )}
              </View>
              <Feather name="arrow-up-left" size={14} color={c.mutedForeground} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Results count */}
      {showResults && (
        <View style={[styles.resultRow, { borderBottomColor: c.border }]}>
          <Text style={[styles.resultCount, { color: c.mutedForeground }]}>
            {filtered.length === 1
              ? t('search_results_count_one', { n: filtered.length })
              : t('search_results_count', { n: filtered.length })}{' '}
            <Text style={{ color: c.text, fontFamily: 'Manrope_600SemiBold' }}>"{query}"</Text>
          </Text>
        </View>
      )}

      {/* Catalog load error — strict API, so a failed fetch must never look
          like an honest "no results" answer */}
      {showResults && svcStatus === 'error' && serverServices == null && (
        <View style={styles.emptyWrap}>
          <View style={[styles.emptyIconWrap, { backgroundColor: c.destructive + '18' }]}>
            <Feather name="wifi-off" size={36} color={c.destructive} />
          </View>
          <Text style={[styles.emptyTitle, { color: c.text }]}>{t('services_load_error')}</Text>
          <TouchableOpacity
            style={[styles.emptyBtn, { backgroundColor: c.primary }]}
            onPress={() => void refreshServices()}
          >
            <Text style={styles.emptyBtnText}>{t('cats_retry')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* No results empty state */}
      {showResults && filtered.length === 0 && !(svcStatus === 'error' && serverServices == null) && (
        <View style={styles.emptyWrap}>
          <View style={[styles.emptyIconWrap, { backgroundColor: c.primaryLight }]}>
            <Feather name="search" size={36} color={c.primary} />
          </View>
          <Text style={[styles.emptyTitle, { color: c.text }]}>{t('search_no_results')}</Text>
          <Text style={[styles.emptySub, { color: c.mutedForeground }]}>
            {t('search_no_results_sub', { query })}
          </Text>
          <TouchableOpacity
            style={[styles.emptyBtn, { backgroundColor: c.primary }]}
            onPress={() => router.push('/quote-request' as any)}
          >
            <Text style={styles.emptyBtnText}>{t('services_get_custom_quote')}</Text>
          </TouchableOpacity>
          {/* Chat is flag-OFF (no conversation endpoint): no button for it. */}
          {isCapabilityEnabled('chat') ? (
            <TouchableOpacity
              style={[styles.emptyBtnOutline, { borderColor: c.primary }]}
              onPress={() => router.push('/(tabs)/inbox' as any)}
            >
              <Feather name="message-circle" size={16} color={c.primary} />
              <Text style={[styles.emptyBtnOutlineText, { color: c.primary }]}>{t('services_start_live_chat')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Results list */}
      {showResults && filtered.length > 0 && (
        <FlatList
          data={filtered}
          keyExtractor={(s) => String(s.id)}
          contentContainerStyle={{ padding: 16, paddingBottom: TAB_HEIGHT + insets.bottom + 16 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item, index }) => (
            <Animated.View entering={FadeInDown.delay(index * 50).duration(300)}>
              <ServerServiceRow service={item} />
            </Animated.View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 14 },
  clearBtn: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  suggestBox: {
    marginHorizontal: 16,
    marginTop: 4,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    zIndex: 10,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  suggestIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestLabel: { fontFamily: 'Manrope_500Medium', fontSize: 14 },
  suggestSub: { fontFamily: 'Manrope_400Regular', fontSize: 12, marginTop: 1 },
  resultRow: { paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1 },
  resultCount: { fontFamily: 'Manrope_400Regular', fontSize: 13 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyIconWrap: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 18, textAlign: 'center' },
  emptySub: { fontFamily: 'Manrope_400Regular', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyBtn: { marginTop: 4, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 28 },
  emptyBtnText: { fontFamily: 'Manrope_600SemiBold', fontSize: 15, color: '#FFF' },
  emptyBtnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 28,
    borderWidth: 1.5,
  },
  emptyBtnOutlineText: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
});
