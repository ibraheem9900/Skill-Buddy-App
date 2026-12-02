/**
 * invoiceSummary.ts — the client's order breakdown, from the REAL invoice.
 *
 * THE ONLY SOURCE IS GET /api/v1/jobs/{job_id}/invoice (InvoiceResponse). The
 * backend sends every figure the breakdown needs, so NOTHING is recomputed here:
 *
 *   subtotal            decimal string (net, before VAT)
 *   vat_rate            decimal string, e.g. "0.24"
 *   vat_amount          decimal string
 *   platform_fee_rate   decimal string
 *   platform_fee_amount decimal string
 *   total_amount        decimal string (what the client pays)
 *   amount_paid         decimal string
 *   due_date            ISO datetime or null
 *   status              UNPAID | PARTIALLY_PAID | PAID | OVERDUE | CANCELLED | REFUNDED
 *   escrow_released_at  ISO datetime or null
 *
 * WHY NO LOCAL VAT RATE: the app used to carry a 24% constant in the demo
 * payment fixtures. There is no written product decision for a VAT rate, so this
 * module never multiplies anything — it displays the server's own net, VAT and
 * total. A figure the server did not send is simply absent from the rows (the
 * card is then marked `partial`), never filled in with an estimate.
 *
 * All money is converted to INTEGER cents once (lib/earnings.centsOf) so the rows
 * can never drift by a rounding error. An unreadable total means there is no
 * invoice to show: the helper returns null rather than a zeroed-out card.
 */

import { centsOf } from '@/lib/earnings';

export type InvoiceStatus =
  | 'UNPAID'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELLED'
  | 'REFUNDED';

const INVOICE_STATUSES: readonly InvoiceStatus[] = [
  'UNPAID',
  'PARTIALLY_PAID',
  'PAID',
  'OVERDUE',
  'CANCELLED',
  'REFUNDED',
];

export interface InvoiceWire {
  id?: number | null;
  job_id?: number | null;
  subtotal?: string | number | null;
  vat_rate?: string | number | null;
  vat_amount?: string | number | null;
  platform_fee_rate?: string | number | null;
  platform_fee_amount?: string | number | null;
  total_amount?: string | number | null;
  currency?: string | null;
  status?: string | null;
  amount_paid?: string | number | null;
  due_date?: string | null;
  escrow_released_at?: string | null;
}

export type InvoiceLineKey = 'subtotal' | 'vat' | 'platform_fee' | 'total' | 'paid';

export interface InvoiceLine {
  key: InvoiceLineKey;
  cents: number;
  /** The total line is set apart in the card. */
  emphasis: boolean;
}

export interface InvoiceSummary {
  lines: InvoiceLine[];
  totalCents: number;
  /** The server's VAT percentage (24 for "0.24"), or null when unreadable. */
  vatRatePercent: number | null;
  /** The enum value when the server sent one it recognises. */
  status: InvoiceStatus | null;
  /** True when the invoice itself says the money left escrow. */
  escrowReleased: boolean;
  dueDateIso: string | null;
  currency: string;
  /** Some of the server's figures were missing, so not every row is shown. */
  partial: boolean;
}

/** "0.24" → 24 (one decimal kept: "0.245" → 24.5); unreadable → null. */
export function vatPercent(vatRate: string | number | null | undefined): number | null {
  if (vatRate === null || vatRate === undefined || vatRate === '') return null;
  const n = typeof vatRate === 'number' ? vatRate : Number(vatRate);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 1000) / 10;
}

/** A positive, readable money field, or null (a zero row is not worth a line). */
function positiveCents(value: string | number | null | undefined): number | null {
  const cents = centsOf(value ?? null);
  if (cents === null || cents <= 0) return null;
  return cents;
}

function nonNegativeCents(value: string | number | null | undefined): number | null {
  const cents = centsOf(value ?? null);
  if (cents === null || cents < 0) return null;
  return cents;
}

function readableDate(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? value : null;
}

function statusOf(value: string | null | undefined): InvoiceStatus | null {
  if (typeof value !== 'string') return null;
  const upper = value.toUpperCase() as InvoiceStatus;
  return INVOICE_STATUSES.includes(upper) ? upper : null;
}

/**
 * The invoice card as data, or null when there is nothing trustworthy to show.
 *
 * A `total_amount` is the minimum: without it the breakdown would be a guess, so
 * the caller renders nothing at all. Every other row is optional and simply
 * omitted when unreadable — which is exactly what `partial` records.
 */
export function buildInvoiceSummary(
  invoice: InvoiceWire | null | undefined
): InvoiceSummary | null {
  if (!invoice || typeof invoice !== 'object') return null;

  const totalCents = centsOf(invoice.total_amount ?? null);
  if (totalCents === null || totalCents < 0) return null;

  const subtotal = nonNegativeCents(invoice.subtotal);
  const vat = nonNegativeCents(invoice.vat_amount);
  const fee = positiveCents(invoice.platform_fee_amount);
  const paid = positiveCents(invoice.amount_paid);

  const lines: InvoiceLine[] = [];
  if (subtotal !== null) lines.push({ key: 'subtotal', cents: subtotal, emphasis: false });
  if (vat !== null && vat > 0) lines.push({ key: 'vat', cents: vat, emphasis: false });
  if (fee !== null) lines.push({ key: 'platform_fee', cents: fee, emphasis: false });
  lines.push({ key: 'total', cents: totalCents, emphasis: true });
  if (paid !== null) lines.push({ key: 'paid', cents: paid, emphasis: false });

  return {
    lines,
    totalCents,
    vatRatePercent: vatPercent(invoice.vat_rate),
    status: statusOf(invoice.status),
    escrowReleased: readableDate(invoice.escrow_released_at) !== null,
    dueDateIso: readableDate(invoice.due_date),
    currency: typeof invoice.currency === 'string' && invoice.currency.length > 0 ? invoice.currency : 'EUR',
    partial: subtotal === null || vat === null,
  };
}

/** The translation key for a status chip, or null when there is no status. */
export function invoiceStatusKey(status: InvoiceStatus | null): string | null {
  if (!status) return null;
  return `invoice_status_${status.toLowerCase()}`;
}

/** Cents → "30.00" for `<Price amount>` (an EUR decimal string, never a float). */
export function centsToAmount(cents: number | null | undefined): string | null {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return null;
  return (Math.round(cents) / 100).toFixed(2);
}
