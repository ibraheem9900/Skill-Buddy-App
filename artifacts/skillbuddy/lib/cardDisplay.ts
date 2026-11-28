/**
 * cardDisplay.ts — the single card-display rule for the whole app.
 *
 * A saved card is described ONLY by brand, last four digits and expiry. The
 * full number never lives on the device or in our backend (the payment
 * provider holds a token), so this module accepts just those fields.
 */

export type CardBrandName = 'visa' | 'mastercard' | 'amex' | 'discover' | 'unknown' | string;

export interface SavedCardSummary {
  brand?: CardBrandName | null;
  last4?: string | null;
  /** `MM/YY` or `MM/YYYY`; any other shape is dropped. */
  expiry?: string | null;
}

export function cardBrandLabel(brand: CardBrandName | null | undefined): string {
  switch ((brand ?? '').toLowerCase()) {
    case 'visa':
      return 'Visa';
    case 'mastercard':
      return 'Mastercard';
    case 'amex':
      return 'American Express';
    case 'discover':
      return 'Discover';
    default:
      return 'Card';
  }
}

/** `•••• •••• •••• 1234` (always four groups, whatever the brand). */
export function maskCardNumber(last4: string | null | undefined): string {
  const digits = (last4 ?? '').replace(/\D/g, '').slice(-4);
  if (digits.length !== 4) return '•••• •••• •••• ••••';
  return `•••• •••• •••• ${digits}`;
}

/** `12/28` from `12/2028`, and unchanged when already short. */
export function formatCardExpiry(value: string | null | undefined): string {
  const match = (value ?? '').trim().match(/^(\d{2})\s*\/\s*(\d{2,4})$/);
  if (!match) return '';
  const year = match[2].length === 4 ? match[2].slice(2) : match[2];
  return `${match[1]}/${year}`;
}

/** One line for a receipt/row: `Visa •••• •••• •••• 1234 · 12/28`. */
export function describeCard(card: SavedCardSummary | null | undefined): string {
  if (!card) return '';
  const parts = [cardBrandLabel(card.brand), maskCardNumber(card.last4)];
  const expiry = formatCardExpiry(card.expiry);
  if (expiry) parts.push(expiry);
  return parts.join(' · ');
}

/**
 * Reject anything that looks like a full PAN reaching a display layer: a
 * 13–19 digit run means the caller passed the wrong field, and the last four
 * must come from the provider, not from the middle of a number.
 */
export function isSafeCardSummary(card: SavedCardSummary | null | undefined): boolean {
  if (!card) return false;
  const last4 = card.last4 ?? '';
  return /^\d{4}$/.test(last4);
}
