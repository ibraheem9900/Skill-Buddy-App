import {
  buildInvoiceSummary,
  centsToAmount,
  invoiceStatusKey,
  vatPercent,
} from '../invoiceSummary';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

/* ── The server's figures are shown verbatim ──────────────────────────────── */

const invoice = {
  subtotal: '24.19',
  vat_rate: '0.24',
  vat_amount: '5.81',
  platform_fee_rate: '0.05',
  platform_fee_amount: '0.99',
  total_amount: '30.00',
  currency: 'EUR',
  status: 'UNPAID',
  amount_paid: '0.00',
  due_date: null,
  escrow_released_at: null,
};

const summary = buildInvoiceSummary(invoice)!;
eq('subtotal cents', summary.lines[0].cents, 2419);
eq('vat cents', summary.lines[1].cents, 581);
eq('fee cents', summary.lines[2].cents, 99);
eq('total is the last paid-for row', summary.totalCents, 3000);
eq('the total row is emphasised', summary.lines.find((l) => l.key === 'total')?.emphasis, true);
eq('a zero amount_paid is not a row', summary.lines.some((l) => l.key === 'paid'), false);
eq('net + VAT = total', summary.lines[0].cents + summary.lines[1].cents, summary.totalCents);
eq('vat rate as a percentage', summary.vatRatePercent, 24);
eq('the status comes from the enum', summary.status, 'UNPAID');
eq('nothing is missing', summary.partial, false);
eq('currency', summary.currency, 'EUR');
eq('no escrow release yet', summary.escrowReleased, false);

/* ── Paid invoices ────────────────────────────────────────────────────────── */

const paid = buildInvoiceSummary({
  ...invoice,
  status: 'PAID',
  amount_paid: '30.00',
  escrow_released_at: '2026-12-01T10:00:00Z',
})!;
eq('the paid row appears', paid.lines.some((l) => l.key === 'paid'), true);
eq('paid status', paid.status, 'PAID');
eq('escrow was released', paid.escrowReleased, true);
eq('the paid amount', paid.lines.find((l) => l.key === 'paid')?.cents, 3000);

/* ── Defensive input: nothing is invented ─────────────────────────────────── */

eq('null invoice', buildInvoiceSummary(null), null);
eq('undefined invoice', buildInvoiceSummary(undefined), null);
eq('no total → no card', buildInvoiceSummary({ subtotal: '10.00' }), null);
eq('unreadable total → no card', buildInvoiceSummary({ total_amount: 'n/a' }), null);
eq('negative total → no card', buildInvoiceSummary({ total_amount: '-1.00' }), null);

const bare = buildInvoiceSummary({ total_amount: '12.50' })!;
eq('a bare invoice still totals', bare.totalCents, 1250);
eq('a bare invoice is partial', bare.partial, true);
eq('a bare invoice has just the total row', bare.lines.length, 1);
eq('a bare invoice has no VAT figure', bare.vatRatePercent, null);
eq('an unknown status is dropped', bare.status, null);

const zeroVat = buildInvoiceSummary({ total_amount: '10.00', subtotal: '10.00', vat_amount: '0.00' })!;
eq('a zero VAT row is omitted', zeroVat.lines.some((l) => l.key === 'vat'), false);

/* ── Small helpers ────────────────────────────────────────────────────────── */

eq('vat percent from 0.245', vatPercent('0.245'), 24.5);
eq('vat percent from a number', vatPercent(0.2), 20);
eq('vat percent unreadable', vatPercent('abc'), null);
eq('vat percent absent', vatPercent(null), null);
eq('status key', invoiceStatusKey('PARTIALLY_PAID'), 'invoice_status_partially_paid');
eq('no status key', invoiceStatusKey(null), null);
eq('cents to amount', centsToAmount(3000), '30.00');
eq('cents to amount keeps cents', centsToAmount(5), '0.05');
eq('unreadable cents', centsToAmount(null), null);

if (failures.length > 0) {
  for (const failure of failures) console.log(`✗ invoiceSummary: ${failure}`);
  console.log(`invoiceSummary: ${passed}/${passed + failures.length} assertions passed`);
}
console.log(`invoiceSummary: ${passed}/${passed} assertions passed`);
