import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { type BidLocale } from '@/lib/bid';
import { formatDurationMinutes } from '@/lib/bidRanking';
import { adaptBid } from '@/lib/bidsAdapter';
import Price from '@/components/Price';
import {
  arrivalsFromBid,
  proposedTimesSummary,
  type BidTaskWindow,
} from '@/lib/bidTimes';
import { initialsFor, providerDisplayName } from '@/lib/profileDisplay';
import { rememberProvider } from '@/lib/publicProfiles';
import { splitTable } from '@/lib/jobSchedule';
import { clockOf, formatDayLabel, formatTimeLabel, formatWindowLabel } from '@/lib/timeSlots';
import type { BidResponse } from '@/types';

interface Props {
  bid: BidResponse;
  /** The app's current language — money/distance are formatted for it. */
  locale: BidLocale;
  /** The job's task windows — supplies the real DATE for each proposed start. */
  tasks?: BidTaskWindow[];
  /**
   * The bid came from the server's `recommended` block. Never decided here: the
   * backend owns the split (schema JobBidsResponse), so the badge cannot drift
   * from what the client is actually being told.
   */
  recommended?: boolean;
  /** Arrived with the latest refresh — plays the arrival animation once. */
  isNew?: boolean;
  onPress: () => void;
  /**
   * The CLIENT's Accept action for this offer, or undefined when it must not be
   * offered at all (a provider looking at the list, an offer already decided, a
   * job that moved on). lib/bid.canAcceptBid makes that decision at the call
   * site — this card only renders the button it is handed, so there is no
   * hardcoded second copy of the rule here.
   */
  onAccept?: () => void;
  /**
   * The CLIENT's Decline action for this offer, or undefined when it must not be
   * offered (a provider looking at the list, an offer already decided, a job that
   * moved on). Decided by lib/bid.canRejectBid at the call site — exactly like
   * onAccept — and rendered as the SECONDARY action in the same row, so it never
   * competes with Accept and no new card layout is invented.
   */
  onReject?: () => void;
  /**
   * Opens the provider's read-only public profile. The screen passes this only
   * when it can build one from the snapshot the bid already carries; the card
   * never links to a page it cannot fill.
   */
  onViewProfile?: () => void;
}

/**
 * One incoming offer, as the CLIENT sees it.
 *
 * Shown: photo, name, offered price, arrival time, star rating, badge count and
 * badge tier, plus a Recommended badge for the server's top-3 block and an
 * Accepted marker on the offer that was accepted.
 *
 * NOT shown, on purpose: every *_score field and total_score. Those are the
 * platform's ranking inputs (admin data), so the card is deliberately unable to
 * render them — it only reads the provider snapshot and the offer itself.
 *
 * The two actions are opening the provider sheet and — only for the job's own
 * client and only on a still-open job — accepting this offer. Decline is the
 * SECONDARY button in the same row, offered on exactly the same conditions minus
 * the accept decision (lib/bid.canRejectBid); chat/call, restart timer and cancel
 * belong to other tasks and are not rendered here, disabled or otherwise. Each
 * button exists only when the caller passes its handler, which it does only after
 * the corresponding gate in lib/bid said yes.
 */
export default function BidOfferCard({
  bid,
  locale,
  tasks = [],
  recommended,
  isNew,
  onPress,
  onAccept,
  onReject,
  onViewProfile,
}: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [photoFailed, setPhotoFailed] = useState(false);
  const months = useMemo(() => splitTable(t('post_sched_months')), [t]);
  const weekdays = useMemo(() => splitTable(t('post_sched_weekdays')), [t]);

  const { provider } = bid;
  /** EVERYTHING shown below comes from the adapter, never from a raw field. */
  const ui = adaptBid(bid, locale, t('pilot_fallback_name'));

  // The only other-party snapshot the API sends is remembered for the profile
  // screen (there is no public provider endpoint to fetch it from again).
  useEffect(() => {
    rememberProvider(provider);
  }, [provider]);

  // NEVER the raw email as the title (boss screenshot: "zeeshan@gmail.com").
  const displayName = providerDisplayName(provider.name, t('pilot_fallback_name'));
  const completedJobs = ui.jobsCompleted;
  const badgeCount = ui.badgesCount;
  /**
   * The pilot's chosen arrival(s), parsed out of the stored message by
   * lib/bidTimes — the technical line itself is never displayed. One time is
   * shown as "Starts 9:30 AM"; several are labelled per task.
   */
  const arrivals = arrivalsFromBid(bid);
  const truthyMeridiem = { am: t('post_sched_am'), pm: t('post_sched_pm') };
  const proposed = proposedTimesSummary(
    arrivals,
    truthyMeridiem,
    {
      tasks,
      taskLabel: (n) => t('post_task_n', { n }),
      dayLabel: (day) => formatDayLabel(day, months, weekdays),
    }
  );
  // One aligned row per task: Task N · Wed 18 Nov · 10:30 PM, plus the allowed
  // window the arrival belongs to. A multi-task offer used to be ONE run-on
  // paragraph with every task joined by " · ", which was unreadable on a phone.
  const arrivalRows = [...arrivals]
    .filter((arrival) => Number.isFinite(arrival.minutes))
    .sort((a, b) => a.taskNumber - b.taskNumber || a.minutes - b.minutes)
    .map((arrival) => {
      const task = tasks.find((entry) => entry.number === arrival.taskNumber);
      const slot = task?.slots.find(
        (entry) => arrival.minutes >= entry.startMinutes && arrival.minutes < entry.endMinutes
      );
      return {
        key: `${arrival.taskNumber}-${arrival.minutes}`,
        label: t('post_task_n', { n: arrival.taskNumber }),
        time: formatTimeLabel(clockOf(arrival.minutes), truthyMeridiem),
        day: task?.day ? formatDayLabel(task.day, months, weekdays) : null,
        slot: slot
          ? formatWindowLabel(
              clockOf(slot.startMinutes),
              clockOf(slot.endMinutes),
              truthyMeridiem
            )
          : null,
      };
    });
  const distance = ui.distanceLabel;
  const rating = ui.ratingLabel;
  const showPhoto = !!ui.avatarUrl && !photoFailed;
  const accepted = bid.status === 'ACCEPTED';
  /** The offer's own expected duration: the new field first, the legacy one after. */
  const etaMinutes =
    typeof bid.total_eta_minutes === 'number' && Number.isFinite(bid.total_eta_minutes)
      ? bid.total_eta_minutes
      : typeof bid.eta_minutes === 'number' && Number.isFinite(bid.eta_minutes)
        ? bid.eta_minutes
        : null;
  const etaText = formatDurationMinutes(etaMinutes, {
    h: t('cbids_eta_h'),
    min: t('cbids_eta_min'),
  });
  /** The provider's OWN credibility (0–100), never the bid's ranking score. */
  const credibility =
    typeof provider.credibility_score === 'number' &&
    Number.isFinite(provider.credibility_score) &&
    provider.credibility_score >= 0
      ? Math.round(provider.credibility_score)
      : null;

  return (
    <Animated.View entering={isNew ? FadeInDown.duration(320) : undefined}>
      <TouchableOpacity
        style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}
        activeOpacity={0.85}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={displayName}
      >
        {recommended || accepted ? (
          <View style={styles.tagRow}>
            {recommended ? (
              <View style={[styles.tag, { backgroundColor: c.primaryLight }]}>
                <MaterialCommunityIcons name="star" size={11} color={c.primary} />
                <Text style={[styles.tagText, { color: c.primary }]}>
                  {t('cbids_recommended')}
                </Text>
              </View>
            ) : null}
            {accepted ? (
              <View style={[styles.tag, { backgroundColor: c.successLight }]}>
                <Feather name="check-circle" size={11} color={c.success} />
                <Text style={[styles.tagText, { color: c.success }]}>
                  {t('bid_status_accepted')}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.topRow}>
          {showPhoto ? (
            <Image
              source={{ uri: ui.avatarUrl as string }}
              style={styles.avatar}
              contentFit="cover"
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            // Same fallback language as the rest of the app: the initial on a
            // tinted disc when there is no photo (or it fails to load).
            <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: c.muted }]}>
              <Text style={[styles.avatarInitial, { color: c.primary }]}>
                {ui.avatarInitial}
              </Text>
            </View>
          )}

          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
              {displayName}
            </Text>
            <View style={styles.metaRow}>
              {rating ? (
                <>
                  <Feather name="star" size={12} color={c.rating} />
                  <Text style={[styles.metaText, { color: c.mutedForeground }]}>{rating}</Text>
                </>
              ) : null}
              {completedJobs !== null ? (
                <>
                  {rating ? <View style={[styles.dot, { backgroundColor: c.mutedForeground }]} /> : null}
                  <Feather name="check-circle" size={11} color={c.mutedForeground} />
                  <Text style={[styles.metaText, { color: c.mutedForeground }]}>
                    {t('profile_jobs_done', { n: completedJobs })}
                  </Text>
                </>
              ) : null}
              {badgeCount !== null ? (
                <>
                  <View style={[styles.dot, { backgroundColor: c.mutedForeground }]} />
                  <MaterialCommunityIcons
                    name="shield-check-outline"
                    size={13}
                    color={c.mutedForeground}
                  />
                  <Text style={[styles.metaText, { color: c.mutedForeground }]}>
                    {t('profile_badges_count', { n: badgeCount })}
                  </Text>
                </>
              ) : null}
              {distance ? (
                <>
                  <View style={[styles.dot, { backgroundColor: c.mutedForeground }]} />
                  <Feather name="map-pin" size={11} color={c.mutedForeground} />
                  <Text style={[styles.metaText, { color: c.mutedForeground }]}>{distance}</Text>
                </>
              ) : null}
              {credibility !== null ? (
                <>
                  <View style={[styles.dot, { backgroundColor: c.mutedForeground }]} />
                  <Feather name="shield" size={11} color={c.mutedForeground} />
                  <Text style={[styles.metaText, { color: c.mutedForeground }]}>
                    {t('cbids_credibility')} {credibility}
                  </Text>
                </>
              ) : null}
            </View>
            {provider.badge_tier ? (
              <Text style={[styles.tier, { color: c.primary }]} numberOfLines={1}>
                {provider.badge_tier}
              </Text>
            ) : null}
          </View>

          <View style={styles.offerWrap}>
            {/* The ONE price renderer: EUR (whole euros kept whole) + credit points. */}
            <Price amount={bid.offered_price} variant="stacked" trimCents align="right" />
            {etaText ? (
              <Text style={[styles.eta, { color: c.mutedForeground }]} numberOfLines={1}>
                {t('cbids_eta_label')}: {etaText}
              </Text>
            ) : null}
          </View>
        </View>

        {proposed ? (
          proposed.single ? (
            <View style={styles.arrivalRow}>
              <Feather name="clock" size={11} color={c.mutedForeground} />
              <Text style={[styles.arrivalText, { color: c.mutedForeground }]}>
                {t('bid_starts', { time: proposed.text })}
              </Text>
            </View>
          ) : (
            <View style={styles.taskList}>
              {arrivalRows.map((row) => (
                <View key={row.key} style={styles.taskRow}>
                  <Text
                    style={[styles.taskLabel, { color: c.mutedForeground }]}
                    numberOfLines={1}
                  >
                    {row.label}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.taskTime, { color: c.text }]} numberOfLines={1}>
                      {row.day ? `${row.day} · ${row.time}` : row.time}
                    </Text>
                    {row.slot ? (
                      <Text
                        style={[styles.taskSlot, { color: c.mutedForeground }]}
                        numberOfLines={1}
                      >
                        {row.slot}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )
        ) : null}

        {onViewProfile ? (
          <TouchableOpacity
            style={styles.profileLink}
            onPress={onViewProfile}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('profile_view')}
          >
            <Feather name="user" size={12} color={c.primary} />
            <Text style={[styles.profileLinkText, { color: c.primary }]}>{t('profile_view')}</Text>
          </TouchableOpacity>
        ) : null}

        {(onAccept || onReject) && (
          <View style={styles.actions}>
            {onAccept ? (
              <TouchableOpacity
                style={[
                  styles.acceptBtn,
                  { borderColor: c.primary, backgroundColor: c.primaryLight },
                ]}
                onPress={onAccept}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={t('cbids_accept')}
              >
                <Feather name="check" size={15} color={c.primary} />
                <Text style={[styles.acceptText, { color: c.primary }]}>{t('cbids_accept')}</Text>
              </TouchableOpacity>
            ) : null}
            {onReject ? (
              <TouchableOpacity
                style={[styles.rejectBtn, { borderColor: c.destructive }]}
                onPress={onReject}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={t('cbids_reject')}
              >
                <Feather name="x" size={15} color={c.destructive} />
                <Text style={[styles.rejectText, { color: c.destructive }]}>
                  {t('cbids_reject')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10, marginBottom: 12 },
  tagRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  tagText: { fontFamily: 'Manrope_600SemiBold', fontSize: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: 'Manrope_700Bold', fontSize: 17 },
  name: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginBottom: 3 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  arrivalRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  taskList: {
    marginTop: 8,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'transparent',
  },
  taskRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  taskLabel: { width: 58, fontFamily: 'Manrope_600SemiBold', fontSize: 11, lineHeight: 16 },
  taskTime: { fontFamily: 'Manrope_500Medium', fontSize: 12, lineHeight: 16 },
  taskSlot: { fontFamily: 'Manrope_400Regular', fontSize: 10, lineHeight: 14, marginTop: 1 },
  arrivalText: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 11, lineHeight: 16 },
  metaText: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  dot: { width: 2.5, height: 2.5, borderRadius: 1.25, marginHorizontal: 2 },
  tier: { fontFamily: 'Manrope_500Medium', fontSize: 11, marginTop: 3 },
  offerWrap: { alignItems: 'flex-end', maxWidth: '42%' },
  price: { fontFamily: 'Manrope_700Bold', fontSize: 17 },
  eta: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 2, textAlign: 'right' },
  profileLink: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingVertical: 4 },
  profileLinkText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  actions: { flexDirection: 'row', gap: 8 },
  acceptBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 22, paddingVertical: 10, marginTop: 2 },
  acceptText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  rejectBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 22, paddingVertical: 10, marginTop: 2 },
  rejectText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
});
