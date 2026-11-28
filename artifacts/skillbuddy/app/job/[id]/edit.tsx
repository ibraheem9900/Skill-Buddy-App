import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAppAlert } from '@/context/AlertModalContext';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import BrandedLoader from '@/components/BrandedLoader';
import DateStrip from '@/components/DateStrip';
import TimeChoices from '@/components/TimeChoices';
import TaskEditSheet from '@/components/TaskEditSheet';
import { authApi } from '@/services/api';
import { useJobDetail } from '@/hooks/useJobDetail';
import useTimeSlots from '@/hooks/useTimeSlots';
import { useRepostJob } from '@/hooks/useRepostJob';
import { splitTable } from '@/lib/jobSchedule';
import {
  canDeleteDay,
  dayDeleteBlockKey,
  dayWindowKeys,
  jobEditHasChanges,
  nextFreeDayKey,
  normalizeAnytime,
  type EditableDay,
  type EditableJob,
} from '@/lib/bossFeedback';
import { selectionWindow, slotByKey, type TimeChoice } from '@/lib/jobBooking';
import {
  applyTaskSlots,
  buildTask,
  normalizeDraftTasks,
  slotCodesOf,
  type TaskDraft,
} from '@/lib/postWizard';
import {
  DAY_END_MINUTES,
  clampHours,
  clockOf,
  exceedsHoursCap,
  formatDayLabel,
  localStartOf,
  formatTimeLabel,
  formatWindowLabel,
  maxHoursForStart,
  minutesOf,
  parseScheduleSegments,
  segmentsForTasks,
} from '@/lib/timeSlots';
import {
  HOURS_MIN,
  buildUpdateJobRequest,
  editDayChoices,
  editDayLabel,
  editHoursCap,
  isOutsideEditWindow,
  jobToEditValues,
  localDateKey,
  parseLocalDateKey,
  userWordCount,
  validateJobEdit,
  type JobEditErrorKey,
  type JobEditField,
  type JobEditValues,
} from '@/lib/jobUpdate';

/**
 * Edit Job — PATCH /api/v1/jobs/{job_id} (schema JobUpdate).
 *
 * Only the four fields the endpoint accepts are ever sent: description,
 * scheduled_at and expected_hours here; the title is NOT editable and is never
 * included. The address has its own endpoints and status/type are out of scope.
 *
 * What this screen deliberately does NOT do
 *   • no Job Title field (the title stays the service name);
 *   • no 60-day chip row: the same 7-day window as Post a Job, with the job's
 *     own date left untouched when it falls outside it;
 *   • no arbitrary clock chips: the five client windows + Anytime, preselected
 *     from the job's stored window courtesy of lib/timeSlots.deriveSlotOf;
 *   • no per-task editing: JobUpdate has no milestones field and the live spec
 *     has no milestone endpoint, so a MULTI_DAY job's tasks are shown READ-ONLY
 *     with the reason, and only its description can change.
 *
 * Gating: is_editable false replaces the form entirely, so nobody fills in a
 * form the server will reject. The PATCH response is adopted whole.
 */
export default function EditJobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const showAlert = useAppAlert();

  const numericId = /^\d+$/.test(id ?? '') ? Number(id) : null;

  const { status: detailStatus, job, serverMessage, retry } = useJobDetail(numericId);
  const { status: slotsStatus, refresh: refreshSlots } = useTimeSlots();

  const [form, setForm] = useState<JobEditValues | null>(null);
  const [clientErrors, setClientErrors] = useState<
    Partial<Record<JobEditField, JobEditErrorKey>>
  >({});
  const [hoursNotice, setHoursNotice] = useState<number | null>(null);
  /**
   * ROUND 18: the job's tasks, as ONE entry per day carrying every allowed
   * slot. Seeded from the server through normalizeDraftTasks, edited with the
   * SAME multi-slot sheet the wizard uses, and sent as `milestones` with the
   * repost (the only edit path left — the old /edit-tasks screen is gone).
   */
  const [tasks, setTasks] = useState<TaskDraft[] | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const { repost, reposting } = useRepostJob();
  const prefilled = useRef(false);
  /**
   * P1-B — the INITIAL snapshot the "did anything change" question compares
   * against, captured once when the form is filled. Comparing against a fresh
   * render's state was the bug that produced "No changes yet" after the user had
   * actually typed a new description.
   */
  const initialEdit = useRef<EditableJob | null>(null);
  const editingTask = tasks?.find((task) => task.key === editingKey) ?? null;
  const editingIndex = tasks?.findIndex((task) => task.key === editingKey) ?? -1;

  /**
   * P1-A — days are always shown in DATE order and numbered Day 1, Day 2 …,
   * so adding a day in the middle or deleting any day renumbers the list.
   */
  const orderedTasks = useMemo(() => {
    const list = [...(tasks ?? [])];
    list.sort((a, b) => String(a.dayKey ?? '').localeCompare(String(b.dayKey ?? '')));
    return list;
  }, [tasks]);

  /** P1-A — delete a day, with the fade-in confirmation dialog. */
  const confirmDeleteDay = (task: TaskDraft) => {
    const total = tasks?.length ?? 0;
    const blocked = dayDeleteBlockKey(total, true);
    if (blocked) {
      showAlert({ title: t('editday_delete_title'), message: t(blocked), icon: 'info' });
      return;
    }
    showAlert({
      title: t('editday_delete_title'),
      message: t('editday_delete_msg'),
      icon: 'trash-2',
      buttons: [
        { text: t('action_cancel'), style: 'cancel' },
        {
          text: t('editday_delete_ok'),
          style: 'destructive',
          onPress: () =>
            setTasks((current) =>
              current ? current.filter((entry) => entry.key !== task.key) : current
            ),
        },
      ],
    });
  };

  /**
   * P1-A — add a day. The date is the first unused day of the same seven-day
   * window the wizard offers; the day opens straight into the slot/hours editor
   * (the same date + time-slot picker the Date & Time step uses).
   */
  const addDay = () => {
    if (!canDeleteDay((tasks?.length ?? 0) + 1, true)) return;
    const used = (tasks ?? []).map((task) => task.dayKey);
    const nextKey = nextFreeDayKey(used, dayWindowKeys(new Date()));
    if (!nextKey) {
      showAlert({ title: t('editday_add'), message: t('editday_no_dates'), icon: 'info' });
      return;
    }
    const day = parseLocalDateKey(nextKey);
    if (!day) return;
    const draft: TaskDraft = {
      ...buildTask(day, 1),
      dayKey: nextKey,
      hours: 1,
      timeSlots: ['08_11'],
    };
    setTasks((current) => normalizeDraftTasks([...(current ?? []), draft]));
    setEditingKey(draft.key);
  };

  const months = useMemo(() => splitTable(t('post_sched_months')), [t]);
  const weekdays = useMemo(() => splitTable(t('post_sched_weekdays')), [t]);
  const meridiem = useMemo(
    () => ({ am: t('post_sched_am'), pm: t('post_sched_pm') }),
    [t]
  );

  // Pre-fill ONCE from the loaded job so a background refetch can never wipe
  // what the user is typing.
  useEffect(() => {
    if (!job || prefilled.current) return;
    setForm(jobToEditValues(job));
    // Seed the task editor: every milestone becomes its day's task, all slots.
    const milestones = [...(job.milestones ?? [])].sort(
      (a, b) => a.sequence - b.sequence || a.id - b.id
    );
    if (milestones.length > 0) {
      const drafts: TaskDraft[] = milestones.map((milestone) => {
        const dateKey = milestone.scheduled_date ?? localDateKey(new Date());
        const day = parseLocalDateKey(dateKey) ?? new Date();
        const hours = Math.max(1, Number.parseInt(String(milestone.expected_hours ?? '1'), 10) || 1);
        return {
          ...buildTask(day, hours),
          dayKey: dateKey,
          hours,
          timeSlots: (milestone.time_slots ?? []).map((slot) => slot.code),
        };
      });
      setTasks(normalizeDraftTasks(drafts));
    } else {
      setTasks(null);
    }
    // P1-B — the snapshot the dirty check compares against, taken from the
    // server's own values before anything is typed.
    const values = jobToEditValues(job);
    initialEdit.current = {
      description: values.description,
      days:
        milestones.length > 0
          ? milestones.map((milestone) => ({
              date: milestone.scheduled_date ?? null,
              slots: (milestone.time_slots ?? []).map((slot) => slot.code),
              expectedHours:
                Number.parseInt(String(milestone.expected_hours ?? '1'), 10) || 1,
              note: '',
            }))
          : [
              {
                date: values.original.dateKey,
                slots: values.original.timeCodes,
                expectedHours: values.original.expectedHours,
                note: '',
              },
            ],
    };
    prefilled.current = true;
  }, [job]);

  useEffect(() => {
    if (hoursNotice === null) return;
    const timer = setTimeout(() => setHoursNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [hoursNotice]);

  /** Add/remove ONE allowed slot; the task keeps at least one. */
  const toggleTime = (next: TimeChoice) => {
    setForm((prev) => {
      if (!prev) return prev;
      const current = prev.times ?? (prev.time ? [prev.time] : []);
      const exists = current.some((entry) =>
        next.kind === 'anytime'
          ? entry.kind === 'anytime'
          : entry.kind === 'slot' && entry.key === next.key
      );
      const times = exists
        ? current.filter((entry) =>
            next.kind === 'anytime'
              ? entry.kind !== 'anytime'
              : !(entry.kind === 'slot' && entry.key === next.key)
          )
        : [...current, next];
      const starts = times
        .map((entry) => selectionWindow(entry))
        .filter((win): win is { start: { hour: number; minute: number }; end: { hour: number; minute: number } } => win !== null)
        .map((win) => minutesOf(win.start))
        .filter((minutes): minutes is number => minutes !== null);
      const cap = starts.length > 0 ? maxHoursForStart(Math.max(...starts)) : null;
      const expectedHours =
        cap !== null && exceedsHoursCap(prev.expectedHours, cap)
          ? clampHours(prev.expectedHours, cap)
          : prev.expectedHours;
      if (cap !== null && expectedHours !== prev.expectedHours) setHoursNotice(cap);
      return { ...prev, times, time: times[times.length - 1] ?? null, expectedHours };
    });
    clearError('scheduled_at');
    clearError('expected_hours');
  };

  const clearError = (field: JobEditField) => {
    setClientErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const errorText = (field: JobEditField): string | null =>
    clientErrors[field] ? t(clientErrors[field]!) : null;

  const submit = useCallback(async () => {
    if (!form || reposting) return;
    // The flag is the gate — never a client guess about the status.
    if (job?.is_editable !== true) return;

    const validation = validateJobEdit(form);
    setClientErrors(validation.fieldErrors);
    if (!validation.ok) return;

    const body = buildUpdateJobRequest(form, meridiem);
    // P1-B — the REAL dirty check: current state vs the snapshot taken on open,
    // covering the description AND every day's date, slots, hours and note.
    const currentDays: EditableDay[] =
      form.original.isMultiDay && orderedTasks.length > 0
        ? orderedTasks.map((task) => ({
            date: task.dayKey,
            slots: slotCodesOf(task),
            expectedHours: Math.max(1, task.hours),
            note: '',
          }))
        : [
            {
              date: form.dateKey ?? form.original.dateKey,
              slots: normalizeAnytime(
                (form.times ?? (form.time ? [form.time] : [])).map((choice) =>
                  choice.kind === 'anytime' ? 'anytime' : choice.key
                )
              ),
              expectedHours: form.expectedHours,
              note: '',
            },
          ];
    const dirty =
      initialEdit.current === null
        ? Object.keys(body).length > 0
        : jobEditHasChanges(initialEdit.current, {
            description: form.description,
            days: currentDays,
          });
    if (!dirty) {
      showAlert({
        title: t('editjob_no_changes_title'),
        message: t('editjob_no_changes_msg'),
        icon: 'info',
      });
      return;
    }

    // EDIT = REPOST. The API cannot replace milestones or clear bids, so a new
    // job is created and published FIRST; the old job is cancelled only after
    // that (hooks/useRepostJob owns the order).
    const outcome = await repost(job, body, t('repost_cancel_reason'));

    if (outcome.ok) {
      // The repost copies the OLD milestones. If the tasks were edited here,
      // PATCH the NEW job with one milestone per day (date + every slot +
      // hours) — proven live in Round 17/18. A failure is reported, never
      // swallowed: the job exists either way.
      if (tasks && tasks.length > 0) {
        const before = JSON.stringify(
          [...(job.milestones ?? [])]
            .sort((a, b) => a.sequence - b.sequence)
            .map((milestone) => ({
              date: milestone.scheduled_date ?? '',
              slots: (milestone.time_slots ?? []).map((slot) => slot.code),
            }))
        );
        const after = JSON.stringify(
          tasks.map((task) => ({ date: task.dayKey, slots: task.timeSlots }))
        );
        if (before !== after) {
          try {
            await authApi.updateJob(outcome.job.id, {
              milestones: tasks.map((task) => ({
                date: task.dayKey,
                time_slots: task.timeSlots,
                expected_hours: Math.max(1, task.hours),
              })),
            });
          } catch (error: unknown) {
            showAlert({
              title: t('repost_success_title'),
              message:
                (error as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
                t('jobd_edit_err_server'),
              icon: 'alert-circle',
            });
            router.replace(`/job/${outcome.job.id}` as any);
            return;
          }
        }
      }
      showAlert({
        title: t('repost_success_title'),
        message: outcome.feeCharged
          ? `${t('repost_success_msg')} ${t('repost_success_fee')}`
          : t('repost_success_msg'),
        icon: 'check-circle',
      });
      router.replace(`/job/${outcome.job.id}` as any);
      return;
    }

    if (outcome.stage === 'busy') return;

    if (outcome.stage === 'invalid') {
      showAlert({
        title: t('repost_create_failed_title'),
        message: t(
          outcome.reason === 'address' ? 'repost_no_address' : 'repost_no_schedule'
        ),
        icon: 'alert-circle',
      });
      return;
    }

    if (outcome.stage === 'create') {
      showAlert({
        title: t('repost_create_failed_title'),
        message: outcome.message ?? t('repost_create_failed_msg'),
        icon: 'alert-triangle',
      });
      return;
    }

    if (outcome.stage === 'publish') {
      showAlert({
        title: t('repost_publish_failed_title'),
        message: outcome.message ?? t('repost_publish_failed_msg'),
        icon: 'alert-triangle',
        buttons: [
          {
            text: t('repost_publish_failed_open'),
            onPress: () => router.replace(`/job/${outcome.draft.id}` as any),
          },
          { text: t('repost_notice_cancel'), style: 'cancel' },
        ],
      });
      return;
    }

    // The new job is live but the old one is not cancelled: open the old job so
    // it can be cancelled manually.
    showAlert({
      title: t('repost_cancel_failed_title'),
      message: outcome.message ?? t('repost_cancel_failed_msg'),
      icon: 'alert-triangle',
      buttons: [
        {
          text: t('repost_cancel_failed_open'),
          onPress: () => router.replace(`/job/${job.id}` as any),
        },
        { text: t('repost_notice_cancel'), style: 'cancel' },
      ],
    });
  }, [form, reposting, job, meridiem, repost, showAlert, t, router, tasks, orderedTasks]);

  const header = (title: string) => (
    <View style={[styles.header, { backgroundColor: c.background, borderBottomColor: c.border }]}>
      <BackButton />
      <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.headerSpacer} />
    </View>
  );

  if (numericId === null) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('job_edit'))}
        <View style={styles.stateWrap}>
          <Feather name="slash" size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>{t('jobd_unavailable_title')}</Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {t('jobd_unavailable_msg')}
          </Text>
        </View>
      </View>
    );
  }

  if (detailStatus === 'idle' || detailStatus === 'loading' || !form) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <BrandedLoader size={44} />
      </View>
    );
  }

  if (detailStatus !== 'ready' || !job) {
    const unavailable = detailStatus === 'notfound' || detailStatus === 'forbidden';
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('job_edit'))}
        <View style={styles.stateWrap}>
          <Feather name={unavailable ? 'slash' : 'alert-circle'} size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>
            {unavailable ? t('jobd_unavailable_title') : t('jobd_load_error')}
          </Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {unavailable ? serverMessage ?? t('jobd_unavailable_msg') : t('jobd_load_error_sub')}
          </Text>
          <TouchableOpacity style={[styles.stateBtn, { backgroundColor: c.primary }]} onPress={retry}>
            <Text style={[styles.stateBtnText, { color: c.primaryForeground }]}>
              {t('jobs_retry')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.stateBtnOutline, { borderColor: c.border }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.stateBtnText, { color: c.text }]}>{t('jobd_back_to_jobs')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (job.is_editable !== true) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('job_edit'))}
        <View style={styles.stateWrap}>
          <Feather name="lock" size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>
            {t('editjob_not_editable_title')}
          </Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {t('editjob_not_editable_msg')}
          </Text>
          <TouchableOpacity
            style={[styles.stateBtn, { backgroundColor: c.primary }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.stateBtnText, { color: c.primaryForeground }]}>
              {t('jobd_back_to_jobs')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const multiDay = form.original.isMultiDay;
  const words = userWordCount(form.description);
  const cap = editHoursCap(form);
  const chosenDay = parseLocalDateKey(form.dateKey);
  const outsideWindow = isOutsideEditWindow(form.dateKey);
  const dayChoices = editDayChoices();

  // Multi-day tasks: read-only rows built from the milestones + stored line.
  const storedMilestones = [...(job.milestones ?? [])].sort(
    (a, b) => a.sequence - b.sequence || a.id - b.id
  );
  const segments = segmentsForTasks(
    parseScheduleSegments(job.description),
    storedMilestones.length
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      {header(t('job_edit'))}

      {/* FIX (keyboard): in edge-to-edge mode the Android window does not
          resize, so the shared aware scroller (react-native-keyboard-controller,
          already in the APK) lifts the focused field above the keyboard. */}
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: styles.scroll.paddingBottom + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        bottomOffset={12}
      >
        {/* Description — the schedule line is stripped and never counted. */}
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: c.text }]}>{t('post_description')}</Text>
          <Text
            style={[styles.counter, { color: words > 500 ? c.destructive : c.mutedForeground }]}
          >
            {t('post_words', { n: words })}
          </Text>
        </View>
        <TextInput
          style={[
            styles.textArea,
            {
              backgroundColor: c.input,
              color: c.text,
              borderColor: errorText('description') ? c.destructive : c.border,
            },
          ]}
          placeholder={t('post_desc_placeholder')}
          placeholderTextColor={c.mutedForeground}
          value={form.description}
          onChangeText={(v) => {
            setForm((prev) => (prev ? { ...prev, description: v } : prev));
            clearError('description');
          }}
          multiline
          numberOfLines={5}
          textAlignVertical="top"
        />
        {errorText('description') ? (
          <Text style={[styles.error, { color: c.destructive }]}>{errorText('description')}</Text>
        ) : null}

        {multiDay ? (
          <>
            {/* MULTI_DAY: ONE row per day showing its date and EVERY allowed
                slot. Tapping a row opens the multi-slot editor; "Save and
                repost" sends the edited `milestones`. */}
            <Text style={[styles.label, { color: c.text }]}>{t('post_tasks')}</Text>

            {orderedTasks.map((task, index) => {
              const codes = slotCodesOf(task);
              // EVERY allowed slot of the day; all five read as one line.
              const windowLabel =
                codes.length === 5
                  ? t('post_time_all_day', {
                      from: formatTimeLabel(clockOf(8 * 60), meridiem),
                      to: formatTimeLabel(clockOf(DAY_END_MINUTES), meridiem),
                    })
                  : codes
                      .map((code) => {
                        const slot = slotByKey(code);
                        return slot ? formatWindowLabel(slot.start, slot.end, meridiem) : '';
                      })
                      .filter(Boolean)
                      .join(', ');
              const when = formatDayLabel(task.day, months, weekdays);
              return (
                <TouchableOpacity
                  key={task.key}
                  onPress={() => setEditingKey(task.key)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={t('post_task_edit_title', { n: index + 1 })}
                  style={[styles.taskRow, { backgroundColor: c.card, borderColor: c.border }]}
                >
                  <View style={[styles.taskBadge, { backgroundColor: c.primary }]}>
                    <Text style={[styles.taskBadgeText, { color: c.primaryForeground }]}>
                      {index + 1}
                    </Text>
                  </View>
                  <View style={styles.taskBody}>
                    <Text style={[styles.taskTitle, { color: c.text }]}>
                      {/* GLOBAL RULE: the unit of a multi-day job is "Day N". */}
                      {t('editday_title', { n: index + 1 })}
                    </Text>
                    <Text style={[styles.taskMeta, { color: c.mutedForeground }]}>
                      {`${when} · ${windowLabel || t('post_task_time_missing')}`}
                    </Text>
                  </View>
                  <View style={styles.taskActions}>
                    <Feather name="edit-2" size={15} color={c.primary} />
                    {/* P1-A — the trash icon, next to the pencil. */}
                    <TouchableOpacity
                      onPress={() => confirmDeleteDay(task)}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={t('editday_delete_title')}
                    >
                      <Feather
                        name="trash-2"
                        size={15}
                        color={canDeleteDay(orderedTasks.length, true) ? c.destructive : c.mutedForeground}
                      />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })}

            {/* P1-A — "Add day", the same dashed treatment as "Add slot". */}
            <TouchableOpacity
              style={[styles.addDayBtn, { borderColor: c.primary }]}
              onPress={addDay}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Feather name="plus" size={14} color={c.primary} />
              <Text style={[styles.addDayText, { color: c.primary }]}>
                {t('editday_add')}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            {/* Date — the SAME seven days as Post a Job. */}
            <Text style={[styles.label, { color: c.text }]}>{t('post_date')}</Text>
            {outsideWindow ? (
              <TouchableOpacity
                style={[
                  styles.keepChip,
                  {
                    backgroundColor: form.dateKey === null ? c.muted : c.primaryLight,
                    borderColor: form.dateKey === null ? c.border : c.primary,
                  },
                ]}
                onPress={() => {
                  setForm((prev) =>
                    prev ? { ...prev, dateKey: prev.original.dateKey } : prev
                  );
                  clearError('scheduled_at');
                }}
              >
                <Feather name="calendar" size={13} color={c.primary} />
                <Text style={[styles.keepChipText, { color: c.text }]}>
                  {t('editjob_keep_date', {
                    date: editDayLabel(form.original.dateKey, months, weekdays),
                  })}
                </Text>
              </TouchableOpacity>
            ) : null}
            <DateStrip
              selected={chosenDay ? [chosenDay] : []}
              activeKey={form.dateKey}
              onToggle={(day) => {
                const key = localDateKey(day);
                setForm((prev) =>
                  prev ? { ...prev, dateKey: prev.dateKey === key ? prev.original.dateKey : key } : prev
                );
                clearError('scheduled_at');
              }}
              weekdays={weekdays}
              months={months}
              disabled={() => false}
              status={() => null}
            />

            {/* Time — the server slots + Anytime, preselected from the job. */}
            <Text style={[styles.label, { color: c.text }]}>{t('post_time')}</Text>
            {slotsStatus === 'loading' ? (
              <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('post_slots_loading')}</Text>
            ) : null}
            {slotsStatus === 'error' ? (
              <View style={{ marginBottom: 8 }}>
                <Text style={[styles.error, { color: c.destructive }]}>{t('post_slots_error')}</Text>
                <TouchableOpacity onPress={() => void refreshSlots()}>
                  <Text style={[styles.label, { color: c.primary }]}>{t('post_slots_retry')}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            <TimeChoices
              choice={form.time}
              day={chosenDay ?? dayChoices[0]}
              onChange={() => undefined}
              selected={form.times ?? (form.time ? [form.time] : [])}
              onToggle={toggleTime}
            />
            {errorText('scheduled_at') ? (
              <Text style={[styles.error, { color: c.destructive }]}>
                {errorText('scheduled_at')}
              </Text>
            ) : null}

            {/* Expected hours, capped by the 11 PM rule for this start. */}
            <Text style={[styles.label, { color: c.text }]}>{t('post_hours')}</Text>
            <View
              style={[
                styles.stepper,
                {
                  backgroundColor: c.input,
                  borderColor: errorText('expected_hours') ? c.destructive : c.border,
                  opacity: cap === null ? 0.55 : 1,
                },
              ]}
            >
              <TouchableOpacity
                style={[styles.stepperBtn, { backgroundColor: c.muted }]}
                onPress={() => {
                  setForm((prev) =>
                    prev
                      ? { ...prev, expectedHours: Math.max(HOURS_MIN, prev.expectedHours - 1) }
                      : prev
                  );
                  clearError('expected_hours');
                }}
                disabled={cap === null || form.expectedHours <= HOURS_MIN}
              >
                <Feather name="minus" size={16} color={c.text} />
              </TouchableOpacity>
              <Text style={[styles.stepperValue, { color: c.text }]}>
                {form.expectedHours === 1
                  ? t('post_hours_value', { n: form.expectedHours })
                  : t('post_hours_value_plural', { n: form.expectedHours })}
              </Text>
              <TouchableOpacity
                style={[
                  styles.stepperBtn,
                  { backgroundColor: c.muted, opacity: cap !== null && form.expectedHours >= cap ? 0.4 : 1 },
                ]}
                onPress={() => {
                  setForm((prev) =>
                    prev
                      ? {
                          ...prev,
                          expectedHours: clampHours(prev.expectedHours + 1, cap ?? HOURS_MIN),
                        }
                      : prev
                  );
                  clearError('expected_hours');
                }}
                disabled={cap === null || form.expectedHours >= cap}
              >
                <Feather name="plus" size={16} color={c.text} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.hint, { color: c.mutedForeground }]}>
              {cap === null
                ? t('post_hours_pick_time')
                : t('post_hours_cap', {
                    n: cap,
                    time: formatTimeLabel(clockOf(DAY_END_MINUTES), meridiem),
                  })}
            </Text>
            {hoursNotice !== null ? (
              <View style={[styles.notice, { backgroundColor: c.muted, borderColor: c.border }]}>
                <Feather name="info" size={13} color={c.mutedForeground} />
                <Text style={[styles.noticeText, { color: c.mutedForeground }]}>
                  {t('post_hours_lowered', {
                    n: form.expectedHours,
                    time: formatTimeLabel(clockOf(DAY_END_MINUTES), meridiem),
                  })}
                </Text>
              </View>
            ) : null}
            {errorText('expected_hours') ? (
              <Text style={[styles.error, { color: c.destructive }]}>
                {errorText('expected_hours')}
              </Text>
            ) : null}
          </>
        )}

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: c.primary }, reposting && styles.submitBtnBusy]}
          onPress={() => void submit()}
          disabled={reposting}
          activeOpacity={0.85}
        >
          {reposting ? <ActivityIndicator size="small" color={c.primaryForeground} /> : null}
          <Text style={[styles.submitText, { color: c.primaryForeground }]}>
            {reposting ? t('editjob_saving') : t('editjob_submit')}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScrollViewCompat>

      {/* The SAME multi-slot editor the wizard uses: rows with Change/Delete,
          "Add slot", and the 11 PM hours re-clamp. */}
      <TaskEditSheet
        visible={editingTask !== null}
        onClose={() => setEditingKey(null)}
        task={editingTask}
        index={editingIndex < 0 ? 0 : editingIndex}
        onSave={(slots, hours) => {
          if (!editingTask) return;
          setTasks((current) => (current ? applyTaskSlots(current, editingTask.key, slots, hours).tasks : current));
          setEditingKey(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18, flex: 1, textAlign: 'center' },
  headerSpacer: { width: 36 },
  scroll: { padding: 20, paddingBottom: 60 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginTop: 16, marginBottom: 8 },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
  },
  counter: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginBottom: 8 },
  textArea: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: 'Manrope_400Regular',
    fontSize: 14,
    minHeight: 110,
  },
  error: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 4 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 8, lineHeight: 16 },
  keepChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  keepChipText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
  },
  taskBadge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  taskActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  addDayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  addDayText: { fontFamily: 'Manrope_700Bold', fontSize: 13 },
  taskBadgeText: { fontFamily: 'Manrope_700Bold', fontSize: 12 },
  taskBody: { flex: 1, minWidth: 0 },
  taskTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  taskMeta: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 2 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  noticeText: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 16, flex: 1 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  submitBtn: {
    marginTop: 28,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnBusy: { opacity: 0.6 },
  submitText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
  stateTitle: { fontFamily: 'Manrope_700Bold', fontSize: 16, textAlign: 'center' },
  stateSub: { fontFamily: 'Manrope_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  stateBtn: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  stateBtnOutline: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  stateBtnText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
});
