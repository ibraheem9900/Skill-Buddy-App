/**
 * The rebuilt Date & Time step and the new Tasks step, as pure rules.
 *
 *   • the inline 7-day strip (today .. today+6) and its month label;
 *   • ONE active day: select + activate, activate only, deselect;
 *   • SEVERAL windows per selected day, each its own task (Fix 3);
 *   • MIN_DAYS_MULTIPLE = 2 on a MULTI_DAY booking;
 *   • per-task hours with the 11 PM ceiling, re-clamped when the time changes;
 *   • delete → renumbering and the empty state's gate;
 *   • per-task milestones and the Next gate.
 *
 * Run through the same harness as the other lib tests: `pnpm run test`.
 */
import type { TimeChoice } from '../jobBooking';
import {
  activeAfterDelete,
  activeDayOf,
  agendaWindow,
  applyDayTap,
  applyTaskTime,
  buildTask,
  buildTaskMilestones,
  dayKey,
  distinctDayCount,
  firstUntimedTask,
  hasBookableTime,
  MAX_SLOTS_PER_DAY,
  MIN_DAYS_MULTIPLE,
  monthSpanLabel,
  removeTaskDraft,
  setTaskHours,
  setTaskTime,
  syncTasks,
  taskHoursCap,
  taskKeyOf,
  tasksForDay,
  toggleSlot,
  toggleTaskSlot,
  validateTasks,
  applyTaskSlots,
  validateTaskSlots,
  allSlotCodes,
  hoursCapOfSlots,
  isAllDaySlots,
  normalizeDraftTasks,
  slotCodesOf,
  type DaySelection,
  type TaskDraft,
} from '../postWizard';
import { seedClientSlots } from './slotFixtures';

seedClientSlots();

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function check(label: string, ok: boolean) {
  if (ok) {
    passed += 1;
  } else {
    failures.push(label);
    console.log(`FAIL ${label}`);
  }
}

function eq<T>(label: string, actual: T, expected: T) {
  check(`${label} (got ${String(actual)}, want ${String(expected)})`, actual === expected);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Tuesday 20 October 2026, 14:00 local (matching the other wizard tests).
const NOW = new Date(2026, 9, 20, 14, 0, 0, 0);
const SLOT_8_11: TimeChoice = { kind: 'slot', key: 'MORNING' };
const SLOT_11_14: TimeChoice = { kind: 'slot', key: 'MIDDAY' };
const SLOT_17_20: TimeChoice = { kind: 'slot', key: 'EVENING' };
const SLOT_20_23: TimeChoice = { kind: 'slot', key: 'NIGHT' };
const ANYTIME_9_12: TimeChoice = {
  kind: 'anytime',
  start: { hour: 9, minute: 0 },
  end: { hour: 12, minute: 0 },
};

const day = (dayOfMonth: number, month = 9, year = 2026) => new Date(year, month, dayOfMonth);

/** The task key for a day + window (the task's identity is the pair). */
const keyFor = (dayOfMonth: number, time: TimeChoice | null) =>
  taskKeyOf(dayKey(day(dayOfMonth)), time);

/* ── The window ──────────────────────────────────────────────────────────── */

const window = agendaWindow(NOW);
eq('the strip is seven days', window.length, 7);
eq('the strip starts today', dayKey(window[0]), '2026-10-20');
eq('the strip ends on day seven', dayKey(window[6]), '2026-10-26');
eq('month label', monthSpanLabel(window, MONTHS), 'Oct 2026');
check('today still has a window at 2 PM', hasBookableTime(window[0], NOW));
check(
  'today has no window at 11:30 PM',
  !hasBookableTime(window[0], new Date(2026, 9, 20, 23, 30))
);

/* ── The selection state machine ─────────────────────────────────────────── */

const empty: DaySelection = { days: [], activeKey: null };

// Unselected day → selected AND active, with its task created by the caller.
const firstTap = applyDayTap(empty, day(22), [], NOW);
eq('selecting a day activates it', firstTap.selection.activeKey, '2026-10-22');
eq('one day selected', firstTap.selection.days.length, 1);
eq('nothing removed when selecting', firstTap.removedKeys.length, 0);

// A second, different day becomes active while the first stays selected.
let tasks: TaskDraft[] = syncTasks([], firstTap.selection.days).map((task) =>
  setTaskTime([task], task.key, SLOT_8_11)[0]
);
const secondTap = applyDayTap(firstTap.selection, day(25), tasks, NOW);
eq('second day becomes active', secondTap.selection.activeKey, '2026-10-25');
eq('both days stay selected', secondTap.selection.days.length, 2);
tasks = syncTasks(tasks, secondTap.selection.days);

// Tapping a selected-but-inactive day only activates it.
const activateOnly = applyDayTap(secondTap.selection, day(22), tasks, NOW);
eq('tapping a selected day activates it', activateOnly.selection.activeKey, '2026-10-22');
eq('activating removes nothing', activateOnly.removedKeys.length, 0);
eq('activating keeps both days', activateOnly.selection.days.length, 2);

// Tapping the ACTIVE day deselects it and hands back every key to drop.
const deselect = applyDayTap(activateOnly.selection, day(22), tasks, NOW);
eq('the active day is removed', deselect.selection.days.length, 1);
eq('the removed key is reported', deselect.removedKeys[0], tasks.find((task) => task.dayKey === '2026-10-22')!.key);
eq('another selected day becomes active', deselect.selection.activeKey, '2026-10-25');
tasks = tasks.filter((task) => !deselect.removedKeys.includes(task.key));

// Removing the last selected day leaves no active day.
const last = applyDayTap(deselect.selection, day(25), tasks, NOW);
eq('removing the last day leaves none', last.selection.days.length, 0);
eq('and no active day', last.selection.activeKey, null);

// Today with no windows left cannot be added.
const lateNow = new Date(2026, 9, 20, 23, 30);
const refused = applyDayTap(empty, day(20), [], lateNow);
eq('a spent today cannot be selected', refused.selection.days.length, 0);

/* ── One prompt per day, tasks kept in sync ──────────────────────────────── */

let list = syncTasks([], [day(20), day(22)]);
eq('one task per selected day', list.length, 2);
eq('tasks are chronological', dayKey(list[0].day), '2026-10-20');
eq('a new task starts untimed', list[0].time, null);
eq('a new task starts at one hour', list[0].hours, 1);
check('untimed tasks block Next', firstUntimedTask(list, NOW) >= 0);

list = setTaskTime(list, keyFor(22, null), SLOT_17_20);
eq('the chosen day gets its time', list[1].time?.kind, 'slot');
eq('the identity follows the window', list[1].key, keyFor(22, SLOT_17_20));
eq('the other day stays untimed', list[0].time, null);
eq('firstUntimedTask names the untimed one', firstUntimedTask(list, NOW), 0);

// TODAY at 2 PM can no longer book 8-11 (it has started), so its own evening
// window is used — the per-day validity rule, not a shared time.
list = setTaskTime(list, keyFor(20, null), SLOT_17_20);
eq('every task can be timed independently', firstUntimedTask(list, NOW), -1);
eq('the Next gate opens', validateTasks(list, NOW), null);

// Deselecting a day drops its task; the SURVIVING day keeps its own window
// (each task owns its time now, so dropping a different day must not reset it).
const kept = syncTasks(list, [day(20)]);
eq('deselecting drops the task', kept.length, 1);
eq('and its identity still names the day', kept[0].dayKey, '2026-10-20');
eq('the surviving day keeps its window', kept[0].time?.kind, 'slot');
eq('and its identity is the DAY (one task per day)', kept[0].key, '2026-10-20#none');

// A newly selected day gets a fresh card.
const regrown = syncTasks(kept, [day(20), day(24)]);
eq('a re-selected day gets a new card', regrown.length, 2);
eq('without the old time', regrown[1].time, null);

/* ── FIX 3: several windows on one day ───────────────────────────────────── */

const twoDays = syncTasks([], [day(28), day(29)]);
const day28 = day(28);

const slotOne = toggleTaskSlot(twoDays, day28, SLOT_8_11);
eq('the first window is added', slotOne.action, 'added');
eq('and replaces the day prompt', tasksForDay(slotOne.tasks, '2026-10-28').length, 1);

// ROUND 18: ONE task per day, MANY slots. A second window is a second chip on
// the SAME card, never a second task (the "7 tasks for 3 days" bug).
const slotTwo = toggleTaskSlot(slotOne.tasks, day28, SLOT_11_14);
eq('a second window on the same day is added', slotTwo.action, 'added');
eq('the day still has ONE task card', tasksForDay(slotTwo.tasks, '2026-10-28').length, 1);
eq(
  'that card allows BOTH windows in chronological order',
  slotCodesOf(tasksForDay(slotTwo.tasks, '2026-10-28')[0]).join(','),
  'MORNING,MIDDAY'
);
eq('its primary window is the first slot', tasksForDay(slotTwo.tasks, '2026-10-28')[0].time?.kind === 'slot' ? (tasksForDay(slotTwo.tasks, '2026-10-28')[0].time as { key: string }).key : '', 'MORNING');
eq('the other day keeps its prompt', tasksForDay(slotTwo.tasks, '2026-10-29').length, 1);
eq('two distinct dates are counted once each', distinctDayCount(slotTwo.tasks), 2);

const removedSlot = toggleTaskSlot(slotTwo.tasks, day28, SLOT_11_14);
eq('tapping the window again removes it', removedSlot.action, 'removed');
eq('the first window stays', slotCodesOf(tasksForDay(removedSlot.tasks, '2026-10-28')[0]).join(','), 'MORNING');

// Anytime = ALL FIVE real API slots (never a pseudo-code on the wire).
const anytime = toggleTaskSlot(slotTwo.tasks, day28, ANYTIME_9_12);
eq('Anytime is added', anytime.action, 'added');
eq('and is alone on its day', tasksForDay(anytime.tasks, '2026-10-28').length, 1);
eq(
  'Anytime expands to the five API slots',
  slotCodesOf(tasksForDay(anytime.tasks, '2026-10-28')[0]).join(','),
  'MORNING,MIDDAY,AFTERNOON,EVENING,NIGHT'
);
check('a full day is recognised as all-day', isAllDaySlots(slotCodesOf(tasksForDay(anytime.tasks, '2026-10-28')[0])));
eq('and never contains ANYTIME', slotCodesOf(tasksForDay(anytime.tasks, '2026-10-28')[0]).includes('ANYTIME'), false);

// FIX 2: a window tapped while the day carries Anytime SWITCHES the day to
// that window alone (never an ambiguous four-of-five selection).
const afterAnytime = toggleTaskSlot(anytime.tasks, day28, SLOT_17_20);
eq('one window tap on an all-day day leaves that window alone', slotCodesOf(tasksForDay(afterAnytime.tasks, '2026-10-28')[0]).join(','), 'EVENING');
eq('the task is still one per day', tasksForDay(afterAnytime.tasks, '2026-10-28').length, 1);

// All five fit on one card; a sixth is impossible because there are only five.
let capped = syncTasks([], [day(28)]);
for (const code of ['MORNING', 'MIDDAY', 'AFTERNOON', 'EVENING', 'NIGHT']) {
  capped = toggleTaskSlot(capped, day28, { kind: 'slot', key: code }).tasks;
}
eq('all five slots fit on ONE task', slotCodesOf(tasksForDay(capped, '2026-10-28')[0]).length, MAX_SLOTS_PER_DAY);
eq('one card, not five', tasksForDay(capped, '2026-10-28').length, 1);
const sixth = toggleTaskSlot(capped, day28, ANYTIME_9_12);
eq('the all-day tap on an already full day clears it', sixth.action, 'removed');
eq('leaving an empty (untimed) task for the day', slotCodesOf(tasksForDay(sixth.tasks, '2026-10-28')[0]).length, 0);

// Deleting ONE slot keeps the day and its other slots.
// All five windows tapped one by one are the same state as Anytime (the wire
// has no separate code), so one more tap switches to that window alone.
const pruned = toggleTaskSlot(capped, day28, SLOT_11_14).tasks;
eq('one window tap on a five-window day leaves that window', slotCodesOf(tasksForDay(pruned, '2026-10-28')[0]).join(','), 'MIDDAY');
eq('its date survives', distinctDayCount(pruned), 1);
eq('removing the whole day drops one card', removeTaskDraft(pruned, tasksForDay(pruned, '2026-10-28')[0].key).length, 0);

/* ── FIX 3: at least two dates for a multiple-day job ────────────────────── */

eq('the minimum is two days', MIN_DAYS_MULTIPLE, 2);
const oneDayTimed = [{ ...buildTask(day(28)), time: SLOT_8_11, key: keyFor(28, SLOT_8_11) }];
eq(
  'one date is refused for a multiple-day job',
  validateTasks(oneDayTimed, NOW, { bookingType: 'multi_day' }),
  'post_err_dates_min'
);
const twoDaysTimed: TaskDraft[] = [
  { ...buildTask(day(28)), time: SLOT_8_11, key: keyFor(28, SLOT_8_11) },
  { ...buildTask(day(29)), time: SLOT_8_11, key: keyFor(29, SLOT_8_11) },
];
eq('two dates pass', validateTasks(twoDaysTimed, NOW, { bookingType: 'multi_day' }), null);
eq(
  'the single-day rule is unchanged',
  validateTasks(oneDayTimed, NOW, { bookingType: 'one_time' }),
  null
);

// Deleting tasks down to one date blocks again (the Tasks step uses this).
const deletedToOne = removeTaskDraft(twoDaysTimed, keyFor(29, SLOT_8_11));
eq(
  'deleting down to one date blocks Next',
  validateTasks(deletedToOne, NOW, { bookingType: 'multi_day' }),
  'post_err_dates_min'
);

/* ── Per-task hours and the 11 PM ceiling ────────────────────────────────── */

let hours: TaskDraft[] = [buildTask(day(22))];
eq('no time means no ceiling', taskHoursCap(hours[0]), null);
hours = setTaskTime(hours, keyFor(22, null), SLOT_8_11);
eq('an 8-11 window allows 15 h', taskHoursCap(hours[0]), 15);
hours = setTaskTime(hours, hours[0].key, SLOT_20_23);
eq('an 8-11 PM window allows 3 h', taskHoursCap(hours[0]), 3);

hours = setTaskHours(hours, hours[0].key, 12);
eq('hours are clamped to the ceiling', hours[0].hours, 3);
hours = setTaskHours(hours, hours[0].key, 0);
eq('hours never fall below one', hours[0].hours, 1);

// Moving the time later lowers the hours and reports it.
const atEight: TaskDraft[] = [
  { key: keyFor(22, SLOT_8_11), dayKey: '2026-10-22', day: day(22), time: SLOT_8_11, hours: 12, timeSlots: [] },
];
const moved = applyTaskTime(atEight, atEight[0].key, SLOT_17_20);
eq('the new ceiling is applied', moved.tasks[0].hours, 6);
eq('the lowering is reported', moved.loweredFrom, 12);
eq('the edited card keeps its DAY-scoped key', moved.tasks[0].key, '2026-10-22#none');

// Moving earlier keeps the value and reports nothing.
const earlier = applyTaskTime(moved.tasks, moved.tasks[0].key, SLOT_8_11);
eq('hours survive an earlier start', earlier.tasks[0].hours, 6);
eq('nothing is reported', earlier.loweredFrom, null);

// A duplicate (date, window) is refused rather than silently merged.
const duplicate = applyTaskTime(twoDaysTimed, twoDaysTimed[0].key, SLOT_8_11);
eq('editing onto an existing window is a no-op', duplicate.tasks.length, 2);

/* ── Deselecting a time and the Anytime window ───────────────────────────── */

eq('a second tap clears the slot', toggleSlot(SLOT_8_11, 'MORNING'), null);
eq('another slot replaces it', toggleSlot(SLOT_8_11, 'EVENING')?.kind, 'slot');
eq(
  'an Anytime window becomes the choice',
  toggleSlot(ANYTIME_9_12, 'MORNING')?.kind,
  'slot'
);

/* ── Payload: one milestone per task, with its own hours ─────────────────── */

const payloadTasks: TaskDraft[] = [
  { key: keyFor(20, SLOT_8_11), dayKey: '2026-10-20', day: day(20), time: SLOT_8_11, hours: 2, timeSlots: ['MORNING'] },
  { key: keyFor(22, SLOT_17_20), dayKey: '2026-10-22', day: day(22), time: SLOT_17_20, hours: 3, timeSlots: ['EVENING'] },
  { key: keyFor(24, null), dayKey: '2026-10-24', day: day(24), time: null, hours: 1, timeSlots: [] },
];
const milestones = buildTaskMilestones(payloadTasks);
eq('a task without a time is not sent', milestones.length, 2);
eq('the first task carries its own day', milestones[0].date, '2026-10-20');
eq('the first task carries its own slot', milestones[0].time_slots.join(','), 'MORNING');
eq('the second task keeps its own day', milestones[1].date, '2026-10-22');
eq('the second task keeps its own slot', milestones[1].time_slots.join(','), 'EVENING');
eq('each task carries its own hours', milestones[0].expected_hours, 2);
eq('the second task its own too', milestones[1].expected_hours, 3);

// Two windows on ONE date become two milestones with different start times.
const sameDay = [
  { ...buildTask(day(28)), time: SLOT_8_11, key: keyFor(28, SLOT_8_11), hours: 2 },
  { ...buildTask(day(28)), time: SLOT_17_20, key: keyFor(28, SLOT_17_20), hours: 3 },
];
const sameDayMilestones = buildTaskMilestones(sameDay);
eq('two legacy cards of one date collapse into ONE milestone', sameDayMilestones.length, 1);
eq('carrying both allowed slots', sameDayMilestones[0].time_slots.join(','), 'MORNING,EVENING');
eq('and the latest start caps the hours (5 PM -> 6)', sameDayMilestones[0].expected_hours <= 6, true);

/* ── ROUND 18: EVERY selected slot reaches the wire ───────────────────────── */

const multiSlotTask: TaskDraft = {
  ...buildTask(day(20)),
  time: SLOT_8_11,
  key: keyFor(20, SLOT_8_11),
  hours: 3,
  timeSlots: ['MORNING', 'MIDDAY', 'AFTERNOON'],
};
const multiSlotPayload = buildTaskMilestones([multiSlotTask]);
eq('all three slots are sent for one task', multiSlotPayload[0].time_slots.join(','), 'MORNING,MIDDAY,AFTERNOON');
eq(
  'hours are capped by the LATEST allowed start (2 PM -> 9 h), not the first',
  buildTaskMilestones([{ ...multiSlotTask, hours: 15 }])[0].expected_hours,
  9
);
eq(
  'a task whose slots are unset still sends its single window',
  buildTaskMilestones([{ ...buildTask(day(22)), time: SLOT_17_20, key: keyFor(22, SLOT_17_20), hours: 2 }])[0].time_slots.join(','),
  'EVENING'
);

// The single-window path REPLACES the slot set (no stale extras left behind).
const replaced = applyTaskTime([multiSlotTask], multiSlotTask.key, SLOT_17_20).tasks[0];
eq('changing the window collapses the set to that one slot', replaced.timeSlots.join(','), 'EVENING');

/* ── Delete → renumbering and the empty state ───────────────────────────── */

const three: TaskDraft[] = syncTasks([], [day(20), day(22), day(24)]);
const afterDelete = syncTasks(
  three,
  three.filter((task) => task.dayKey !== '2026-10-22').map((task) => task.day)
);
eq('deleting a task drops it from the list', afterDelete.length, 2);
eq('and the strip closes up', dayKey(afterDelete[0].day), '2026-10-20');
eq('numbering follows the new order', dayKey(afterDelete[1].day), '2026-10-24');

const emptyState = activeAfterDelete([], '2026-10-22');
eq('deleting the last task leaves no active day', emptyState.activeKey, null);
eq('and no days', emptyState.days.length, 0);
eq('no task means Next stays blocked', validateTasks([], NOW), 'post_err_dates_pick');
eq('empty tasks have no active task', activeDayOf(emptyState, []), null);

/* ── validateTaskSlots: the Edit-tasks gate (ROUND 17) ───────────────────── */
const slotsDay1: TaskDraft = { ...buildTask(day(20)), timeSlots: ['MORNING', 'MIDDAY'], time: { kind: 'slot', key: 'MORNING' } };
eq('a valid slot set passes', validateTaskSlots([slotsDay1], NOW), null);
eq(
  'a day outside today..today+6 is blocked by the app',
  validateTaskSlots([{ ...buildTask(day(30)), timeSlots: ['MORNING'], time: { kind: 'slot', key: 'MORNING' } }], NOW),
  'post_err_dates_window'
);
eq(
  'a past day is blocked',
  validateTaskSlots([{ ...buildTask(day(1)), timeSlots: ['MORNING'], time: { kind: 'slot', key: 'MORNING' } }], NOW),
  'post_err_dates_past'
);
eq(
  'a task with no slot is blocked',
  validateTaskSlots([{ ...buildTask(day(20)), timeSlots: [] }], NOW),
  'post_err_at_least_one_slot'
);
eq(
  'two tasks on one day are blocked',
  validateTaskSlots([slotsDay1, { ...buildTask(day(20)), timeSlots: ['EVENING'], time: { kind: 'slot', key: 'EVENING' } }], NOW),
  'post_err_tasks_duplicate_day'
);
eq(
  'more than 7 tasks are blocked',
  validateTaskSlots(Array.from({ length: 8 }, (_, i) => ({ ...buildTask(day(20 + i)), timeSlots: ['MORNING'], time: { kind: 'slot' as const, key: 'MORNING' } })), NOW),
  'post_err_dates_max'
);

// applyTaskSlots: one day keeps every slot and re-clamps hours to the latest start.
const multiSlot = applyTaskSlots([buildTask(day(20))], keyFor(20, null), ['MORNING', 'AFTERNOON'], 9).tasks[0];
eq('applyTaskSlots keeps every slot', multiSlot.timeSlots.join(','), 'MORNING,AFTERNOON');
const clampedEarly = applyTaskSlots([buildTask(day(20))], keyFor(20, null), ['EVENING'], 9).tasks[0];
eq('evening start caps hours at 6', clampedEarly.hours, 6);

/* ── ROUND 18: ONE task per day, Anytime = all five slots ─────────────────── */

// The boss's scenario: Mon [MORNING, AFTERNOON, EVENING], Tue [MORNING, MIDDAY,
// EVENING], Wed Anytime -> exactly 3 tasks and 3 milestones (it used to be 7).
let scenario = syncTasks([], [day(21), day(22), day(23)]);
for (const code of ['MORNING', 'AFTERNOON', 'EVENING']) {
  scenario = toggleTaskSlot(scenario, day(21), { kind: 'slot', key: code }).tasks;
}
for (const code of ['MORNING', 'MIDDAY', 'EVENING']) {
  scenario = toggleTaskSlot(scenario, day(22), { kind: 'slot', key: code }).tasks;
}
scenario = toggleTaskSlot(scenario, day(23), ANYTIME_9_12).tasks;
eq('the scenario has exactly 3 tasks', scenario.length, 3);
eq('Mon allows three slots', slotCodesOf(scenario[0]).join(','), 'MORNING,AFTERNOON,EVENING');
eq('Tue allows three slots', slotCodesOf(scenario[1]).join(','), 'MORNING,MIDDAY,EVENING');
eq('Wed allows all five slots', slotCodesOf(scenario[2]).join(','), 'MORNING,MIDDAY,AFTERNOON,EVENING,NIGHT');
const scenarioPayload = buildTaskMilestones(scenario);
eq('the payload is 3 milestones', scenarioPayload.length, 3);
eq('day 1 payload slots', scenarioPayload[0].time_slots.join(','), 'MORNING,AFTERNOON,EVENING');
eq('day 2 payload slots', scenarioPayload[1].time_slots.join(','), 'MORNING,MIDDAY,EVENING');
eq('day 3 payload slots', scenarioPayload[2].time_slots.join(','), 'MORNING,MIDDAY,AFTERNOON,EVENING,NIGHT');
check('no payload ever mentions ANYTIME', !JSON.stringify(scenarioPayload).toUpperCase().includes('ANYTIME'));
eq('all five slots leave a THREE hour ceiling (NIGHT starts at 8 PM)', hoursCapOfSlots(slotCodesOf(scenario[2])), 3);
eq('and the requested 1 hour is kept under that ceiling', scenarioPayload[2].expected_hours, 1);

// A legacy draft (one task per (day, slot), ANYTIME pseudo-code) normalises back.
const legacy: TaskDraft[] = [
  { ...buildTask(day(21)), time: SLOT_8_11, key: keyFor(21, SLOT_8_11), hours: 1 },
  { ...buildTask(day(21)), time: SLOT_17_20, key: keyFor(21, SLOT_17_20), hours: 1 },
  { ...buildTask(day(22)), time: SLOT_8_11, key: keyFor(22, SLOT_8_11), hours: 1 },
  { ...buildTask(day(23)), time: ANYTIME_9_12, key: keyFor(23, null), hours: 3, timeSlots: ['ANYTIME'] },
];
const normalized = normalizeDraftTasks(legacy);
eq('a legacy per-slot draft becomes one task per day', normalized.length, 3);
eq('with the legacy pair unioned', slotCodesOf(normalized[0]).join(','), 'MORNING,EVENING');
eq('the legacy ANYTIME expands to the five real codes', slotCodesOf(normalized[2]).join(','), 'MORNING,MIDDAY,AFTERNOON,EVENING,NIGHT');
check(
  'and an unknown code is dropped, not sent',
  normalizeDraftTasks([{ ...buildTask(day(21)), time: null, timeSlots: ['NOPE'] }]).every((task) => slotCodesOf(task).length === 0)
);
eq('the API has exactly five real slots', allSlotCodes().length, 5);

// Editor operations on ONE card: add until five, delete one, no duplicates.
let editor = toggleTaskSlot(syncTasks([], [day(21)]), day(21), SLOT_8_11).tasks;
editor = toggleTaskSlot(editor, day(21), SLOT_8_11).tasks;
eq('adding the same slot twice removes it instead of duplicating', slotCodesOf(editor[0]).length, 0);
editor = toggleTaskSlot(editor, day(21), SLOT_8_11).tasks;
for (const code of ['MIDDAY', 'AFTERNOON', 'EVENING', 'NIGHT']) {
  editor = toggleTaskSlot(editor, day(21), { kind: 'slot', key: code }).tasks;
}
eq('a full day holds five distinct slots', new Set(slotCodesOf(editor[0])).size, 5);
eq('and is still one task', editor.length, 1);

console.log(`postWizard: ${passed} checks, ${failures.length} failure(s)`);
if (failures.length > 0) {
  throw new Error(`${failures.length} postWizard checks failed`);
}
