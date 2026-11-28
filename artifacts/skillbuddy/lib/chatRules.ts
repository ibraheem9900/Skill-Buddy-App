/**
 * chatRules.ts — who may chat/call, and when.
 *
 * Product rules (also written into the handover as SERVER rules):
 *   BEFORE assignment (bidding) : only the CLIENT may start a chat or a call
 *                                 with a bidder. The provider cannot start one;
 *                                 the provider UI shows a note instead.
 *   AFTER assignment            : either side may start and both may reply.
 *   A provider may always READ and REPLY to a chat the client started, even
 *   before assignment (implemented as allowed — boss decision listed).
 *   A closed chat is read-only for both sides until the client reopens it
 *   (reopen is only offered when the API supports it — it does not today).
 *
 * The chat/call endpoints do not exist in openapi.json, so both capabilities are
 * OFF; this module is still the single source the (hidden) UI will use, and it is
 * unit-tested so turning the flag on cannot change the rules.
 */

export type ChatRole = 'CLIENT' | 'PROVIDER';

export type ChatJobStage = 'BIDDING' | 'ASSIGNED' | 'CLOSED';

export interface ChatRulesJob {
  status?: string | null;
  assigned_provider_id?: string | null;
}

/** Derive the stage from the real job status enum. */
export function chatStageOf(job: ChatRulesJob | null | undefined): ChatJobStage {
  if (!job) return 'BIDDING';
  const status = (job.status ?? '').toUpperCase();
  if (status === 'CLOSED' || status === 'CANCELLED' || status === 'CANCELLED_BY_CLIENT' || status === 'CANCELLED_BY_PROVIDER') {
    return 'CLOSED';
  }
  if (job.assigned_provider_id || status === 'PROVIDER_ASSIGNED' || status === 'IN_PROGRESS' || status === 'PAUSED_BY_CLIENT' || status === 'PAUSED_BY_PROVIDER' || status === 'BLOCKED' || status === 'COMPLETED' || status === 'APPROVED' || status === 'AUTO_APPROVED') {
    return 'ASSIGNED';
  }
  return 'BIDDING';
}

/**
 * May this role START a new chat/call right now?
 * `startedByClient` tells a provider whether a thread already exists to reply to
 * (that never grants the right to start a second one before assignment).
 */
export function canStartChat(
  role: ChatRole,
  job: ChatRulesJob | null | undefined,
  options: { chatClosed?: boolean } = {}
): boolean {
  if (options.chatClosed) return false;
  const stage = chatStageOf(job);
  if (stage === 'CLOSED') return false;
  if (stage === 'BIDDING') return role === 'CLIENT';
  return true;
}

/** May this role send a message in an existing chat? */
export function canReply(
  role: ChatRole,
  job: ChatRulesJob | null | undefined,
  options: { chatClosed?: boolean; participant?: boolean } = {}
): boolean {
  if (options.chatClosed) return false;
  if (options.participant === false) return false;
  const stage = chatStageOf(job);
  if (stage === 'CLOSED') return false;
  return true;
}

/** Is the call button allowed (same rules as starting a chat)? */
export function canCall(
  role: ChatRole,
  job: ChatRulesJob | null | undefined,
  options: { chatClosed?: boolean } = {}
): boolean {
  return canStartChat(role, job, options);
}

/** The note a provider sees before assignment instead of a chat button. */
export function providerPreAssignmentNoteKey(): 'chat.providerCannotStart' {
  return 'chat.providerCannotStart';
}

/** Who is allowed to close a chat (the client only). */
export function canCloseChat(role: ChatRole, job: ChatRulesJob | null | undefined): boolean {
  if (chatStageOf(job) === 'CLOSED') return false;
  return role === 'CLIENT';
}

/**
 * Conversation reuse: one thread per (job, provider) pair. The key is what the
 * bid card passes so opening twice never creates a duplicate.
 */
export function conversationKey(jobId: string, providerId: string): string {
  return `${jobId}::${providerId}`;
}

export function findExistingConversation<T extends { id: string; job_id: string; provider_id: string }>(
  conversations: readonly T[],
  jobId: string,
  providerId: string
): T | null {
  return (
    conversations.find((row) => row.job_id === jobId && row.provider_id === providerId) ?? null
  );
}

/** Inbox ordering: most recent activity first; ties by id for stability. */
export function sortConversations<T extends { last_message_at?: string | null; id: string }>(
  conversations: readonly T[]
): T[] {
  return [...conversations].sort((a, b) => {
    const aMs = Date.parse(a.last_message_at ?? '');
    const bMs = Date.parse(b.last_message_at ?? '');
    const aValue = Number.isFinite(aMs) ? aMs : 0;
    const bValue = Number.isFinite(bMs) ? bMs : 0;
    if (bValue !== aValue) return bValue - aValue;
    return a.id.localeCompare(b.id);
  });
}
