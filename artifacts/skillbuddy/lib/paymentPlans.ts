/**
 * paymentPlans.ts — the client's three payment plans, mapped from the REAL
 * endpoint: GET /api/v1/jobs/{job_id}/payment-options.
 *
 * The backend already decides eligibility and sends, per plan:
 *   method (PAY_NOW | PAY_LATER | INSTALLMENTS | CREDIT_POINTS),
 *   available, message (why not), due_days, number_of_installments,
 *   amount_per_installment (decimal string), required_points, client_balance.
 *
 * NOTHING is recomputed here: no 20-job threshold, no €100 minimum, no VAT or
 * fee arithmetic. The cards are a shape + an order, and the instalment preview
 * dates are the only derived value (today + due_days, purely presentational).
 */

export type PlanMethod = 'PAY_NOW' | 'PAY_LATER' | 'INSTALLMENTS';

export interface PaymentOptionWire {
  method?: string;
  available?: boolean;
  message?: string | null;
  due_days?: number | null;
  number_of_installments?: number | null;
  amount_per_installment?: string | number | null;
  required_points?: number | null;
  client_balance?: number | null;
}

export interface PaymentOptionsWire {
  invoice_id?: number;
  job_id?: number;
  amount?: string | number;
  currency?: string;
  options?: PaymentOptionWire[];
}

export interface PlanCard {
  method: PlanMethod;
  available: boolean;
  /** The backend's reason when the plan is not available (never app copy). */
  reason: string | null;
  dueDays: number | null;
  installments: number | null;
  amountPerInstallment: string | null;
}

export interface InstallmentPreviewRow {
  labelIndex: number;
  dateIso: string;
  amount: string;
}

const PLAN_ORDER: PlanMethod[] = ['PAY_NOW', 'PAY_LATER', 'INSTALLMENTS'];

const isPlanMethod = (value: unknown): value is PlanMethod =>
  value === 'PAY_NOW' || value === 'PAY_LATER' || value === 'INSTALLMENTS';

/**
 * Always returns the three plans in display order. A plan the backend did not
 * send is disabled with a null reason (the UI shows its own "not available"
 * line) — it is never silently dropped.
 */
export function buildPlanCards(response: PaymentOptionsWire | null | undefined): PlanCard[] {
  const wire = Array.isArray(response?.options) ? response!.options! : [];
  return PLAN_ORDER.map((method) => {
    const option = wire.find((item) => item?.method === method);
    return {
      method,
      available: option?.available === true,
      reason: typeof option?.message === 'string' && option.message.length > 0 ? option.message : null,
      dueDays: typeof option?.due_days === 'number' ? option.due_days : null,
      installments:
        typeof option?.number_of_installments === 'number' ? option.number_of_installments : null,
      amountPerInstallment:
        option?.amount_per_installment !== null && option?.amount_per_installment !== undefined
          ? String(option.amount_per_installment)
          : null,
    };
  });
}

/**
 * The instalment dates and amounts the backend described. Returns [] when the
 * backend sent no instalment plan — the preview is never invented.
 */
export function installmentPreview(
  card: PlanCard | null | undefined,
  nowMs: number
): InstallmentPreviewRow[] {
  if (!card || card.method !== 'INSTALLMENTS') return [];
  if (!card.installments || card.installments < 1 || !card.amountPerInstallment) return [];
  const amount = Number(card.amountPerInstallment);
  if (!Number.isFinite(amount)) return [];
  const stepDays = card.dueDays && card.dueDays > 0 ? card.dueDays : 30;
  return Array.from({ length: card.installments }, (_, index) => ({
    labelIndex: index + 1,
    dateIso: new Date(nowMs + index * stepDays * 86_400_000).toISOString(),
    amount: amount.toFixed(2),
  }));
}

/** The Pay Later due date, from the backend's due_days, or null. */
export function payLaterDueDate(card: PlanCard | null | undefined, nowMs: number): string | null {
  if (!card || card.method !== 'PAY_LATER' || !card.dueDays || card.dueDays <= 0) return null;
  return new Date(nowMs + card.dueDays * 86_400_000).toISOString();
}
