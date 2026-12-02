/**
 * chatUi.ts — the chat presentation rules that do NOT need the chat backend.
 *
 * The live API has no conversation/message endpoints, so the chat screens are
 * capability-gated (`isCapabilityEnabled('chat')` is OFF) and show an honest
 * empty state. The RULES below are still real, pure and unit-tested, so the day
 * the endpoints exist the UI cannot disagree with itself:
 *
 *   • sent messages sit RIGHT on the brand (blue/green primary) bubble, received
 *     messages sit LEFT on the neutral surface bubble   → bubbleLayout()
 *   • every message shows its own time, and a day separator marks a new day
 *                                                        → messageTimeLabel()
 *   • delivery state belongs to YOUR OWN message only   → receiptFor()
 *   • the tab badge sums every thread's unread count     → totalUnread()
 *   • threads are ordered by most recent activity        → lib/chatRules.sortConversations
 *
 * No React, no i18n call, no Date.now(): everything is pure so a wrong clock or
 * a malformed row can never crash a thread.
 */

export type MessageDirection = 'outgoing' | 'incoming';

export interface BubbleLayout {
  /** Which edge the bubble hugs. */
  align: 'flex-end' | 'flex-start';
  /** Which theme colour the bubble uses. */
  tone: 'primary' | 'neutral';
  /** Which bottom corner is not rounded (the "tail" side). */
  tailCorner: 'bottom-right' | 'bottom-left';
}

/** The two bubble layouts, exactly the ones the chat screen renders. */
export function bubbleLayout(direction: MessageDirection): BubbleLayout {
  if (direction === 'outgoing') {
    return { align: 'flex-end', tone: 'primary', tailCorner: 'bottom-right' };
  }
  return { align: 'flex-start', tone: 'neutral', tailCorner: 'bottom-left' };
}

/** A message I sent (sender id matches mine) is outgoing. */
export function directionOf(
  senderId: string | number | null | undefined,
  myId: string | number | null | undefined
): MessageDirection {
  if (senderId === null || senderId === undefined) return 'incoming';
  if (myId === null || myId === undefined) return 'incoming';
  return String(senderId) === String(myId) ? 'outgoing' : 'incoming';
}

export type MessageReceipt = 'sent' | 'delivered' | 'read' | 'failed';

/**
 * The backend's delivery states, mapped onto the four the UI shows. An unknown or
 * missing state is 'sent' (the message left this device), never 'read'.
 */
export function receiptFor(state: string | null | undefined): MessageReceipt {
  const value = typeof state === 'string' ? state.toUpperCase() : '';
  if (value === 'DELIVERED') return 'delivered';
  if (value === 'READ' || value === 'SEEN') return 'read';
  if (value === 'FAILED' || value === 'ERROR') return 'failed';
  return 'sent';
}

/**
 * The receipt key to render. ONLY your own message gets a receipt — showing
 * "delivered" under the other person's bubble would be meaningless.
 */
export function receiptLabelKey(
  receipt: MessageReceipt,
  mine: boolean
): string | null {
  if (!mine) return null;
  return `chat_receipt_${receipt}`;
}

/** Two digits, device-local. */
function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Epoch ms → 'HH:MM'; null when the timestamp cannot be read. */
export function messageClock(iso: string | null | undefined): string | null {
  if (typeof iso !== 'string' || iso.trim().length === 0) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Epoch ms → 'YYYY-MM-DD' in device-local time; null when unreadable. */
export function calendarDay(iso: string | null | undefined): string | null {
  if (typeof iso !== 'string' || iso.trim().length === 0) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * The timestamp under a bubble: just the clock for a message sent today, the
 * date for an older one (a chat can span weeks). Null when unreadable, so the
 * bubble renders without a time instead of "NaN".
 */
export function messageTimeLabel(
  iso: string | null | undefined,
  nowMs: number
): string | null {
  const clock = messageClock(iso);
  if (clock === null) return null;
  const day = calendarDay(iso);
  const today = calendarDay(new Date(nowMs).toISOString());
  if (day === null || today === null || day === today) return clock;
  return `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)} ${clock}`;
}

/**
 * Whether a day separator belongs above this message: true for the first
 * message and whenever the day differs from the previous one. An unreadable
 * timestamp never produces a separator (there is no day to name).
 */
export function startsNewDay(
  previousIso: string | null | undefined,
  currentIso: string | null | undefined
): boolean {
  const current = calendarDay(currentIso);
  if (current === null) return false;
  const previous = calendarDay(previousIso);
  return previous !== current;
}

/** Σ unread across threads, integer, never NaN or negative. */
export function totalUnread(
  threads: readonly { unreadCount?: number | null }[] | null | undefined
): number {
  if (!Array.isArray(threads)) return 0;
  let total = 0;
  for (const thread of threads) {
    const count = thread?.unreadCount;
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
      total += Math.floor(count);
    }
  }
  return total;
}

/** The badge text: '' for none, '99+' above 99, else the count. */
export function unreadBadgeLabel(count: number | null | undefined): string {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return '';
  const value = Math.floor(count);
  return value > 99 ? '99+' : String(value);
}

/** The badge's accessibility label count, capped like the text. */
export function unreadBadgeValue(count: number | null | undefined): number {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return 0;
  return Math.min(99, Math.floor(count));
}
