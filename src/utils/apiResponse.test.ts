import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePaymentStatusFromAmounts,
  isValidImageSource,
  resolveDateRange,
  toCanonicalPaymentStatus,
  toUiPaymentStatus,
} from './apiResponse';

test('payment status normalization maps between canonical and UI labels', () => {
  assert.equal(toCanonicalPaymentStatus('Lunas'), 'PAID');
  assert.equal(toCanonicalPaymentStatus('PAID'), 'PAID');
  assert.equal(toCanonicalPaymentStatus('DP'), 'PARTIAL');
  assert.equal(toCanonicalPaymentStatus('PARTIAL'), 'PARTIAL');
  assert.equal(toCanonicalPaymentStatus('Belum Lunas'), 'UNPAID');
  assert.equal(toCanonicalPaymentStatus('UNPAID'), 'UNPAID');
  assert.equal(toCanonicalPaymentStatus('unknown'), 'UNPAID');

  assert.equal(toUiPaymentStatus('PAID'), 'Lunas');
  assert.equal(toUiPaymentStatus('PARTIAL'), 'DP');
  assert.equal(toUiPaymentStatus('UNPAID'), 'Belum Lunas');
});

test('computePaymentStatusFromAmounts derives UNPAID, PARTIAL, and PAID cleanly', () => {
  assert.equal(computePaymentStatusFromAmounts(100000, 0), 'UNPAID');
  assert.equal(computePaymentStatusFromAmounts(100000, 25000), 'PARTIAL');
  assert.equal(computePaymentStatusFromAmounts(100000, 100000), 'PAID');
  assert.equal(computePaymentStatusFromAmounts(100000, 120000), 'PAID');
  assert.equal(computePaymentStatusFromAmounts(0, 0), 'PAID');
});

test('resolveDateRange handles explicit bounds and daily/weekly/monthly/yearly periods', () => {
  assert.deepEqual(
    resolveDateRange({ start_date: '2026-11-01', end_date: '2026-11-30' }),
    { startDate: '2026-11-01', endDate: '2026-11-30' }
  );
  assert.deepEqual(resolveDateRange({ period: 'daily', date: '2026-11-30' }), {
    startDate: '2026-11-30',
    endDate: '2026-11-30',
  });
  assert.deepEqual(resolveDateRange({ period: 'weekly', date: '2026-11-30' }), {
    startDate: '2026-11-24',
    endDate: '2026-11-30',
  });
  assert.deepEqual(resolveDateRange({ period: 'monthly', month: '2026-11' }), {
    startDate: '2026-11-01',
    endDate: '2026-11-31',
  });
  assert.deepEqual(resolveDateRange({ period: 'yearly', year: '2026' }), {
    startDate: '2026-01-01',
    endDate: '2026-12-31',
  });
});

test('isValidImageSource accepts safe local assets and base64 images while rejecting unsafe URLs', () => {
  assert.equal(isValidImageSource('/src/assets/images/laundry_brand_emblem_1796027952370.jpg'), true);
  assert.equal(isValidImageSource('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isValidImageSource(''), true);
  assert.equal(isValidImageSource('/src/assets/images/../secret.txt'), false);
  assert.equal(isValidImageSource('javascript:alert(1)'), false);
});
