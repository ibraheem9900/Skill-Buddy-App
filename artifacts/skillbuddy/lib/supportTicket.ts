/**
 * supportTicket.ts — Contact Support form rules.
 *
 * Topics mirror the backend enum; the message is 10–2000 characters after
 * trimming; the screenshot is optional. Pure so the form and the tests share
 * exactly one rule set.
 */

export const SUPPORT_TOPICS = ['account', 'payments', 'job_issue', 'safety', 'other'] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export const SUPPORT_MESSAGE_MIN = 10;
export const SUPPORT_MESSAGE_MAX = 2000;

export const TOPIC_LABEL_KEYS: Record<SupportTopic, string> = {
  account: 'support_topic_account',
  payments: 'support_topic_payments',
  job_issue: 'support_topic_job',
  safety: 'support_topic_safety',
  other: 'support_topic_other',
};

export function isSupportTopic(value: unknown): value is SupportTopic {
  return typeof value === 'string' && (SUPPORT_TOPICS as readonly string[]).includes(value);
}

export type SupportMessageError = 'required' | 'too_short' | 'too_long';

export function validateSupportMessage(value: string | null | undefined): SupportMessageError | null {
  const text = (value ?? '').trim();
  if (text.length === 0) return 'required';
  if (text.length < SUPPORT_MESSAGE_MIN) return 'too_short';
  if (text.length > SUPPORT_MESSAGE_MAX) return 'too_long';
  return null;
}

export function supportErrorKey(error: SupportMessageError | null): string | null {
  if (!error) return null;
  if (error === 'too_short') return 'support_err_short';
  if (error === 'too_long') return 'support_err_long';
  return 'support_err_required';
}

export interface SupportTicketDraft {
  topic: SupportTopic | null;
  message: string;
  hasScreenshot: boolean;
}

export function canSubmitSupportTicket(draft: SupportTicketDraft): boolean {
  if (!isSupportTopic(draft.topic)) return false;
  return validateSupportMessage(draft.message) === null;
}

export interface SupportTicketPayload {
  topic: SupportTopic;
  message: string;
  role: 'CLIENT' | 'PROVIDER';
  name: string;
  email: string;
  app_version: string;
}

/** The previewed name/email are sent so support can reply even if the account changes. */
export function buildSupportTicketPayload(args: {
  topic: SupportTopic;
  message: string;
  role: 'CLIENT' | 'PROVIDER';
  name: string;
  email: string;
  appVersion: string;
}): SupportTicketPayload {
  return {
    topic: args.topic,
    message: args.message.trim(),
    role: args.role,
    name: args.name.trim(),
    email: args.email.trim(),
    app_version: args.appVersion,
  };
}

/** 0/2000 counter for the message field. */
export function supportCounter(value: string | null | undefined): string {
  const length = (value ?? '').length;
  return `${Math.min(length, SUPPORT_MESSAGE_MAX)}/${SUPPORT_MESSAGE_MAX}`;
}
