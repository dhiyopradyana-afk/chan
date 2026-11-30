import type {
  Expense,
  InventoryItem,
  LaundryTransaction,
  OrderStatus,
  PaymentStatus,
  ShopSettings,
} from '../types';

export const ORDER_STATUSES: OrderStatus[] = [
  'Menunggu antrean',
  'Sedang dicuci',
  'Sedang dikeringkan',
  'Sedang disetrika',
  'Siap diambil',
  'Sudah diambil',
];

export const PAYMENT_STATUSES: PaymentStatus[] = ['Lunas', 'DP', 'Belum Lunas'];

export const JAKARTA_TIMEZONE = 'Asia/Jakarta';

export function getJakartaDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getJakartaDateTimeString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: JAKARTA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

export function formatJakartaDateDisplay(dateStr: string): string {
  if (!dateStr) return '-';
  const clean = dateStr.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: JAKARTA_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(utcDate);
}

export function formatIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const absFormatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.abs(safe));
  return safe < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}

export function normalizeWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function isValidWhatsAppNumber(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

export interface OrderAmountInput {
  quantity: number;
  unitPrice: number;
  discount?: number;
  extraFee?: number;
  paymentStatus: PaymentStatus;
  paidAmount?: number;
}

export interface OrderAmountResult {
  subtotal: number;
  discount: number;
  extraFee: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
}

export function calculateOrderAmounts(input: OrderAmountInput): OrderAmountResult {
  const quantity = Math.max(0, Number(input.quantity) || 0);
  const unitPrice = Math.max(0, Number(input.unitPrice) || 0);
  const discount = Math.max(0, Math.round(Number(input.discount) || 0));
  const extraFee = Math.max(0, Math.round(Number(input.extraFee) || 0));

  const subtotal = Math.round(quantity * unitPrice);
  const totalAmount = Math.max(0, subtotal - discount + extraFee);

  let paidAmount = 0;
  if (input.paymentStatus === 'Lunas') {
    paidAmount = totalAmount;
  } else if (input.paymentStatus === 'DP') {
    const rawDp = Math.max(0, Math.round(Number(input.paidAmount) || 0));
    paidAmount = Math.min(totalAmount, rawDp);
  } else {
    paidAmount = 0;
  }

  const remainingAmount = Math.max(0, totalAmount - paidAmount);
  return {
    subtotal,
    discount,
    extraFee,
    totalAmount,
    paidAmount,
    remainingAmount,
  };
}

export interface FinancialSummary {
  totalOmzet: number;
  totalReceived: number;
  totalPiutang: number;
  totalExpenses: number;
  labaKotor: number;
  labaBersih: number;
  transactionCount: number;
  lunasCount: number;
  dpCount: number;
  belumLunasCount: number;
  lunasTotal: number;
  dpReceivedTotal: number;
  dpRemainingTotal: number;
  belumLunasTotal: number;
}

export function calculateFinancialSummary(
  transactions: Pick<
    LaundryTransaction,
    'total_amount' | 'paid_amount' | 'remaining_amount' | 'payment_status'
  >[],
  expenses: Pick<Expense, 'total_cost'>[]
): FinancialSummary {
  let totalOmzet = 0;
  let totalReceived = 0;
  let totalPiutang = 0;
  let lunasCount = 0;
  let dpCount = 0;
  let belumLunasCount = 0;
  let lunasTotal = 0;
  let dpReceivedTotal = 0;
  let dpRemainingTotal = 0;
  let belumLunasTotal = 0;

  for (const tx of transactions) {
    const total = Math.max(0, Number(tx.total_amount) || 0);
    const paid = Math.max(0, Number(tx.paid_amount) || 0);
    const remaining = Math.max(0, Number(tx.remaining_amount) || 0);

    totalOmzet += total;
    totalReceived += paid;
    totalPiutang += remaining;

    if (tx.payment_status === 'Lunas') {
      lunasCount += 1;
      lunasTotal += total;
    } else if (tx.payment_status === 'DP') {
      dpCount += 1;
      dpReceivedTotal += paid;
      dpRemainingTotal += remaining;
    } else {
      belumLunasCount += 1;
      belumLunasTotal += remaining;
    }
  }

  let totalExpenses = 0;
  for (const exp of expenses) {
    totalExpenses += Math.max(0, Number(exp.total_cost) || 0);
  }

  const labaKotor = totalOmzet - totalExpenses;
  const labaBersih = totalReceived - totalExpenses;

  return {
    totalOmzet,
    totalReceived,
    totalPiutang,
    totalExpenses,
    labaKotor,
    labaBersih,
    transactionCount: transactions.length,
    lunasCount,
    dpCount,
    belumLunasCount,
    lunasTotal,
    dpReceivedTotal,
    dpRemainingTotal,
    belumLunasTotal,
  };
}

export function shiftDateString(baseDate: string, deltaDays: number): string {
  const [y, m, d] = baseDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

export function calculateExpensePeriodTotals(
  expenses: Pick<Expense, 'expense_date' | 'total_cost'>[],
  todayJakarta: string = getJakartaDateString()
): { daily: number; weekly: number; monthly: number } {
  const weekStart = shiftDateString(todayJakarta, -6);
  const monthPrefix = todayJakarta.slice(0, 7);

  let daily = 0;
  let weekly = 0;
  let monthly = 0;

  for (const exp of expenses) {
    const day = exp.expense_date.slice(0, 10);
    const cost = Math.max(0, Number(exp.total_cost) || 0);
    if (day === todayJakarta) {
      daily += cost;
    }
    if (day >= weekStart && day <= todayJakarta) {
      weekly += cost;
    }
    if (day.startsWith(monthPrefix)) {
      monthly += cost;
    }
  }

  return { daily, weekly, monthly };
}

export function isLowStock(item: Pick<InventoryItem, 'stock' | 'min_stock'>): boolean {
  return Number(item.stock) <= Number(item.min_stock);
}

export function calculateInventoryValuation(
  items: Pick<InventoryItem, 'stock' | 'unit_cost'>[]
): number {
  return items.reduce(
    (sum, item) => sum + Math.max(0, Number(item.stock) || 0) * Math.max(0, Number(item.unit_cost) || 0),
    0
  );
}

export function buildWhatsAppReceiptMessage(
  tx: LaundryTransaction,
  shop: Pick<ShopSettings, 'shop_name' | 'address' | 'whatsapp' | 'receipt_header' | 'receipt_footer'>
): string {
  const lines = [
    `*${shop.shop_name}*`,
    shop.receipt_header ? shop.receipt_header : '',
    shop.address ? shop.address : '',
    '--------------------------------',
    `No. Nota : ${tx.invoice_number}`,
    `Tanggal  : ${tx.transaction_date}`,
    `Pelanggan: ${tx.customer_name}`,
    `Layanan  : ${tx.service_name}`,
    `Jumlah   : ${tx.quantity} ${tx.unit} x ${formatIDR(tx.unit_price)}`,
    `Subtotal : ${formatIDR(tx.subtotal)}`,
  ];

  if (tx.discount > 0) {
    lines.push(`Diskon   : -${formatIDR(tx.discount)}`);
  }
  if (tx.extra_fee > 0) {
    lines.push(`Biaya Tambahan: ${formatIDR(tx.extra_fee)}`);
  }

  lines.push(
    `*Total   : ${formatIDR(tx.total_amount)}*`,
    `Metode   : ${tx.payment_method}`,
    `Status Bayar: ${tx.payment_status}`,
    `Dibayar  : ${formatIDR(tx.paid_amount)}`,
    `Sisa     : ${formatIDR(tx.remaining_amount)}`,
    `Status Cucian: ${tx.order_status}`
  );

  if (tx.notes) {
    lines.push(`Catatan  : ${tx.notes}`);
  }

  lines.push('--------------------------------', shop.receipt_footer || 'Terima kasih atas kepercayaan Anda!');
  return lines.filter(Boolean).join('\n');
}

export function buildWhatsAppShareUrl(phone: string, message: string): string {
  const normalized = normalizeWhatsAppNumber(phone);
  const encoded = encodeURIComponent(message);
  if (!normalized) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export type CalculatorEvalResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

type CalcToken =
  | { type: 'number'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'paren'; value: '(' | ')' };

export function formatCalculatorNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Number(value.toFixed(6));
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return String(normalized);
}

export function evaluateCalculatorExpression(rawExpr: string): CalculatorEvalResult {
  const trimmed = rawExpr.trim();
  if (!trimmed) {
    return { ok: false, error: 'Masukkan angka atau rumus perhitungan.' };
  }
  if (trimmed.length > 200) {
    return { ok: false, error: 'Ekspresi terlalu panjang.' };
  }

  const tokens: CalcToken[] = [];
  let i = 0;

  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (i < trimmed.length) {
        const c = trimmed[i];
        if (c >= '0' && c <= '9') {
          numStr += c;
          i += 1;
        } else if (c === '.') {
          dotCount += 1;
          if (dotCount > 1) {
            return { ok: false, error: 'Format angka desimal tidak valid.' };
          }
          numStr += c;
          i += 1;
        } else {
          break;
        }
      }
      if (numStr === '.') {
        return { ok: false, error: 'Format angka tidak valid.' };
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) {
        return { ok: false, error: 'Angka tidak valid.' };
      }
      tokens.push({ type: 'number', value: parsed });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '×' || ch === 'x' || ch === 'X' || ch === '/' || ch === '÷') {
      const normalizedOp =
        ch === '×' || ch === 'x' || ch === 'X'
          ? '*'
          : ch === '÷'
          ? '/'
          : (ch as '+' | '-' | '*' | '/');
      tokens.push({ type: 'op', value: normalizedOp });
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    return { ok: false, error: `Karakter tidak dikenali: "${ch}".` };
  }

  let pos = 0;
  let depth = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        pos += 1;
        const right = parseTerm();
        left = tok.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        pos += 1;
        const right = parseFactor();
        if (tok.value === '/') {
          if (Math.abs(right) < 1e-12) {
            throw new Error('Tidak dapat membagi dengan nol.');
          }
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseFactor(): number {
    if (pos >= tokens.length) {
      throw new Error('Ekspresi belum lengkap.');
    }
    const tok = tokens[pos];
    if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      pos += 1;
      const val = parseFactor();
      return tok.value === '-' ? -val : val;
    }
    if (tok.type === 'number') {
      pos += 1;
      return tok.value;
    }
    if (tok.type === 'paren' && tok.value === '(') {
      depth += 1;
      if (depth > 32) {
        throw new Error('Tanda kurung terlalu dalam.');
      }
      pos += 1;
      const val = parseExpression();
      const closeTok = tokens[pos];
      if (!closeTok || closeTok.type !== 'paren' || closeTok.value !== ')') {
        throw new Error('Tanda kurung tutup ")" tidak ditemukan.');
      }
      pos += 1;
      depth -= 1;
      return val;
    }
    throw new Error('Susunan rumus tidak valid.');
  }

  try {
    const rawValue = parseExpression();
    if (pos < tokens.length) {
      return { ok: false, error: 'Susunan rumus tidak valid.' };
    }
    if (!Number.isFinite(rawValue)) {
      return { ok: false, error: 'Hasil perhitungan di luar batas.' };
    }
    const cleaned = Number(rawValue.toFixed(8));
    const normalized = Object.is(cleaned, -0) ? 0 : cleaned;
    return { ok: true, value: normalized };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Rumus tidak valid.',
    };
  }
}

export function gramsToKilograms(grams: number): number {
  if (!Number.isFinite(grams) || grams <= 0) return 0;
  return Number((grams / 1000).toFixed(3));
}

export function kilogramsToGrams(kg: number): number {
  if (!Number.isFinite(kg) || kg <= 0) return 0;
  return Math.round(kg * 1000);
}


