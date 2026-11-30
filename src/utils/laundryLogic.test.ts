import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppReceiptMessage,
  buildWhatsAppShareUrl,
  calculateExpensePeriodTotals,
  calculateFinancialSummary,
  calculateInventoryValuation,
  calculateOrderAmounts,
  evaluateCalculatorExpression,
  formatCalculatorNumber,
  formatIDR,
  gramsToKilograms,
  isLowStock,
  isValidWhatsAppNumber,
  kilogramsToGrams,
  normalizeWhatsAppNumber,
} from './laundryLogic';

test('formatIDR formats Indonesian Rupiah accurately', () => {
  assert.equal(formatIDR(0), 'Rp0');
  assert.equal(formatIDR(25000), 'Rp25.000');
  assert.equal(formatIDR(-15000), '-Rp15.000');
});

test('calculateOrderAmounts computes Lunas, DP, and Belum Lunas properly', () => {
  const lunas = calculateOrderAmounts({
    quantity: 3.5,
    unitPrice: 7000,
    discount: 1500,
    extraFee: 2000,
    paymentStatus: 'Lunas',
  });
  assert.equal(lunas.subtotal, 24500);
  assert.equal(lunas.totalAmount, 25000);
  assert.equal(lunas.paidAmount, 25000);
  assert.equal(lunas.remainingAmount, 0);

  const dp = calculateOrderAmounts({
    quantity: 2,
    unitPrice: 25000,
    discount: 0,
    extraFee: 0,
    paymentStatus: 'DP',
    paidAmount: 20000,
  });
  assert.equal(dp.totalAmount, 50000);
  assert.equal(dp.paidAmount, 20000);
  assert.equal(dp.remainingAmount, 30000);

  const unpaid = calculateOrderAmounts({
    quantity: 1,
    unitPrice: 20000,
    paymentStatus: 'Belum Lunas',
    paidAmount: 20000,
  });
  assert.equal(unpaid.totalAmount, 20000);
  assert.equal(unpaid.paidAmount, 0);
  assert.equal(unpaid.remainingAmount, 20000);
});

test('calculateFinancialSummary excludes piutang from Laba Bersih', () => {
  const summary = calculateFinancialSummary(
    [
      { total_amount: 100000, paid_amount: 100000, remaining_amount: 0, payment_status: 'Lunas' },
      { total_amount: 60000, paid_amount: 25000, remaining_amount: 35000, payment_status: 'DP' },
      { total_amount: 40000, paid_amount: 0, remaining_amount: 40000, payment_status: 'Belum Lunas' },
    ],
    [{ total_cost: 50000 }, { total_cost: 15000 }]
  );

  assert.equal(summary.totalOmzet, 200000);
  assert.equal(summary.totalReceived, 125000);
  assert.equal(summary.totalPiutang, 75000);
  assert.equal(summary.totalExpenses, 65000);
  assert.equal(summary.labaKotor, 135000);
  assert.equal(summary.labaBersih, 60000); // 125000 - 65000
  assert.equal(summary.lunasCount, 1);
  assert.equal(summary.dpCount, 1);
  assert.equal(summary.belumLunasCount, 1);
});

test('calculateExpensePeriodTotals aggregates daily, 7-day weekly, and monthly expenses', () => {
  const totals = calculateExpensePeriodTotals(
    [
      { expense_date: '2026-11-30', total_cost: 40000 },
      { expense_date: '2026-11-26', total_cost: 60000 },
      { expense_date: '2026-11-05', total_cost: 100000 },
      { expense_date: '2026-10-31', total_cost: 90000 },
    ],
    '2026-11-30'
  );

  assert.equal(totals.daily, 40000);
  assert.equal(totals.weekly, 100000);
  assert.equal(totals.monthly, 200000);
});

test('inventory helpers detect low stock and total valuation', () => {
  assert.equal(isLowStock({ stock: 2, min_stock: 2 }), true);
  assert.equal(isLowStock({ stock: 1, min_stock: 3 }), true);
  assert.equal(isLowStock({ stock: 5, min_stock: 3 }), false);
  assert.equal(
    calculateInventoryValuation([
      { stock: 3, unit_cost: 20000 },
      { stock: 4, unit_cost: 15000 },
    ]),
    120000
  );
});

test('WhatsApp normalization and receipt message builder work cleanly', () => {
  assert.equal(normalizeWhatsAppNumber('0812-3456-7890'), '6281234567890');
  assert.equal(isValidWhatsAppNumber('081234567890'), true);
  assert.equal(isValidWhatsAppNumber('123'), false);

  const msg = buildWhatsAppReceiptMessage(
    {
      id: 1,
      invoice_number: 'LDR-20261130-0001',
      transaction_date: '2026-11-30 14:15:00',
      transaction_day: '2026-11-30',
      customer_id: 1,
      customer_name: 'Budi Santoso',
      customer_whatsapp: '081234567890',
      service_id: 1,
      service_name: 'Cuci Setrika',
      quantity: 3,
      unit: 'kg',
      unit_price: 7000,
      subtotal: 21000,
      discount: 1000,
      extra_fee: 0,
      total_amount: 20000,
      payment_method: 'QRIS',
      payment_status: 'Lunas',
      paid_amount: 20000,
      remaining_amount: 0,
      order_status: 'Menunggu antrean',
      notes: 'Pisahkan putih',
      created_by: 'Admin',
      created_at: '',
      updated_at: '',
    },
    {
      shop_name: 'Laundry Bersih',
      address: 'Jl. Merdeka No. 10',
      whatsapp: '08111222333',
      receipt_header: 'Bersih & Wangi',
      receipt_footer: 'Terima kasih!',
    }
  );
  assert.match(msg, /LDR-20261130-0001/);
  assert.match(msg, /Rp20\.000/);
  const url = buildWhatsAppShareUrl('081234567890', msg);
  assert.ok(url.startsWith('https://wa.me/6281234567890?text='));
});

test('evaluateCalculatorExpression evaluates arithmetic safely with precedence and parentheses', () => {
  const r1 = evaluateCalculatorExpression('2 + 3 * 4');
  assert.deepEqual(r1, { ok: true, value: 14 });

  const r2 = evaluateCalculatorExpression('(2 + 3) * 4');
  assert.deepEqual(r2, { ok: true, value: 20 });

  const r3 = evaluateCalculatorExpression('2.4 + 1.85');
  assert.deepEqual(r3, { ok: true, value: 4.25 });

  const r4 = evaluateCalculatorExpression('0.1 + 0.2');
  assert.deepEqual(r4, { ok: true, value: 0.3 });
  assert.equal(formatCalculatorNumber(0.3000000004), '0.3');

  const r5 = evaluateCalculatorExpression('15000 ÷ 3 × 2 - 500');
  assert.deepEqual(r5, { ok: true, value: 9500 });

  const r6 = evaluateCalculatorExpression('-5 + (10 * 2.5)');
  assert.deepEqual(r6, { ok: true, value: 20 });
});

test('evaluateCalculatorExpression rejects division by zero and malformed syntax', () => {
  const divZero = evaluateCalculatorExpression('10000 / 0');
  assert.equal(divZero.ok, false);

  const empty = evaluateCalculatorExpression('   ');
  assert.equal(empty.ok, false);

  const unclosed = evaluateCalculatorExpression('(2 + 3');
  assert.equal(unclosed.ok, false);

  const badChar = evaluateCalculatorExpression('2 + alert(1)');
  assert.equal(badChar.ok, false);
});

test('gramsToKilograms and kilogramsToGrams convert laundry weights accurately', () => {
  assert.equal(gramsToKilograms(2500), 2.5);
  assert.equal(gramsToKilograms(1250), 1.25);
  assert.equal(gramsToKilograms(375), 0.375);
  assert.equal(gramsToKilograms(0), 0);
  assert.equal(gramsToKilograms(-500), 0);

  assert.equal(kilogramsToGrams(2.5), 2500);
  assert.equal(kilogramsToGrams(1.255), 1255);
  assert.equal(kilogramsToGrams(0), 0);
});


