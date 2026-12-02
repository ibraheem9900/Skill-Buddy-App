import {
  bubbleLayout,
  calendarDay,
  directionOf,
  messageClock,
  messageTimeLabel,
  receiptFor,
  receiptLabelKey,
  startsNewDay,
  totalUnread,
  unreadBadgeLabel,
  unreadBadgeValue,
} from '../chatUi';
import { sortConversations } from '../chatRules';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

/* ── Bubbles: sent right/brand, received left/neutral ─────────────────────── */

eq('my message aligns right', bubbleLayout('outgoing').align, 'flex-end');
eq('my message uses the brand bubble', bubbleLayout('outgoing').tone, 'primary');
eq('my bubble tail is bottom-right', bubbleLayout('outgoing').tailCorner, 'bottom-right');
eq('their message aligns left', bubbleLayout('incoming').align, 'flex-start');
eq('their message uses the neutral bubble', bubbleLayout('incoming').tone, 'neutral');
eq('their bubble tail is bottom-left', bubbleLayout('incoming').tailCorner, 'bottom-left');

eq('same sender id is outgoing', directionOf(7, 7), 'outgoing');
eq('a numeric string id still matches', directionOf('7', 7), 'outgoing');
eq('another sender is incoming', directionOf(8, 7), 'incoming');
eq('a missing sender is incoming', directionOf(null, 7), 'incoming');
eq('a missing own id is incoming', directionOf(7, null), 'incoming');

/* ── Delivery / read receipts ─────────────────────────────────────────────── */

eq('sent', receiptFor('SENT'), 'sent');
eq('delivered', receiptFor('DELIVERED'), 'delivered');
eq('read', receiptFor('read'), 'read');
eq('seen counts as read', receiptFor('SEEN'), 'read');
eq('failed', receiptFor('FAILED'), 'failed');
eq('unknown is only sent', receiptFor('WAT'), 'sent');
eq('missing is only sent', receiptFor(undefined), 'sent');

eq('my sent receipt', receiptLabelKey('sent', true), 'chat_receipt_sent');
eq('my read receipt', receiptLabelKey('read', true), 'chat_receipt_read');
eq('their bubble has no receipt', receiptLabelKey('read', false), null);

/* ── Timestamps ───────────────────────────────────────────────────────────── */

const now = Date.parse('2026-12-03T15:00:00');
eq('clock is HH:MM', messageClock('2026-12-03T09:05:00'), '09:05');
eq('unreadable clock', messageClock('nope'), null);
eq('missing clock', messageClock(null), null);
eq('calendar day', calendarDay('2026-12-03T09:05:00'), '2026-12-03');

eq(
  'today shows only the clock',
  messageTimeLabel('2026-12-03T09:05:00', now),
  '09:05'
);
eq(
  'an older day shows its date',
  messageTimeLabel('2026-11-28T09:05:00', now),
  '28.11.2026 09:05'
);
eq('unreadable time label', messageTimeLabel('x', now), null);

eq('a new thread day starts a separator', startsNewDay(null, '2026-12-03T09:05:00'), true);
eq('another day starts a separator', startsNewDay('2026-12-02T23:59:00', '2026-12-03T00:01:00'), true);
eq('the same day does not', startsNewDay('2026-12-03T00:01:00', '2026-12-03T23:00:00'), false);
eq('an unreadable day never separates', startsNewDay('2026-12-02T00:00:00', 'bad'), false);

/* ── Unread badges ────────────────────────────────────────────────────────── */

eq('total unread', totalUnread([{ unreadCount: 2 }, { unreadCount: 3 }]), 5);
eq('a read thread adds nothing', totalUnread([{ unreadCount: 0 }, { unreadCount: 1 }]), 1);
eq('a broken count is ignored', totalUnread([{ unreadCount: -4 }, { unreadCount: NaN }]), 0);
eq('no threads', totalUnread(null), 0);
eq('badge for 7', unreadBadgeLabel(7), '7');
eq('badge caps at 99+', unreadBadgeLabel(150), '99+');
eq('no badge for zero', unreadBadgeLabel(0), '');
eq('no badge for junk', unreadBadgeLabel(NaN), '');
eq('a11y value caps at 99', unreadBadgeValue(150), 99);
eq('a11y value of zero', unreadBadgeValue(-1), 0);

/* ── Chat list ordering (shared with the inbox) ───────────────────────────── */

const sorted = sortConversations([
  { id: 'a', last_message_at: '2026-12-01T10:00:00Z' },
  { id: 'b', last_message_at: '2026-12-03T10:00:00Z' },
  { id: 'c', last_message_at: null },
]);
eq('most recent first', sorted.map((row) => row.id).join(','), 'b,a,c');

if (failures.length > 0) {
  for (const failure of failures) console.log(`✗ chatUi: ${failure}`);
  console.log(`chatUi: ${passed}/${passed + failures.length} assertions passed`);
}
console.log(`chatUi: ${passed}/${passed} assertions passed`);
