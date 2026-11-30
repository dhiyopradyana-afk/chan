import type { Response } from 'express';
import { getJakartaDateString, shiftDateString } from './laundryLogic.ts';

export class AppError extends Error {
  status: number;
  errors?: unknown;

  constructor(message: string, status = 400, errors?: unknown) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'Berhasil',
  status = 200
) {
  return res.status(status).json({
    success: true,
    message,
    data,
  });
}

export function sendError(
  res: Response,
  message: string,
  status = 400,
  errors?: unknown
) {
  return res.status(status).json({
    success: false,
    message,
    error: message, // compatibility alias for existing client error readers
    ...(errors !== undefined ? { errors } : {}),
  });
}

export type CanonicalPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';
export type UiPaymentStatus = 'Belum Lunas' | 'DP' | 'Lunas';

export function toCanonicalPaymentStatus(raw: string | undefined | null): CanonicalPaymentStatus {
  const val = String(raw ?? '').trim().toUpperCase();
  if (val === 'PAID' || val === 'LUNAS') return 'PAID';
  if (val === 'PARTIAL' || val === 'DP') return 'PARTIAL';
  return 'UNPAID';
}

export function toUiPaymentStatus(raw: string | undefined | null): UiPaymentStatus {
  const canonical = toCanonicalPaymentStatus(raw);
  if (canonical === 'PAID') return 'Lunas';
  if (canonical === 'PARTIAL') return 'DP';
  return 'Belum Lunas';
}

export function computePaymentStatusFromAmounts(
  grandTotal: number,
  paidAmount: number
): CanonicalPaymentStatus {
  if (grandTotal <= 0 || paidAmount >= grandTotal) return 'PAID';
  if (paidAmount > 0) return 'PARTIAL';
  return 'UNPAID';
}

export function resolveDateRange(query: {
  start_date?: string;
  end_date?: string;
  from?: string;
  to?: string;
  period?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  date?: string;
  month?: string;
  year?: string;
}): { startDate: string; endDate: string } {
  const today = getJakartaDateString();
  const explicitStart = (query.start_date || query.from || '').slice(0, 10);
  const explicitEnd = (query.end_date || query.to || '').slice(0, 10);

  if (explicitStart || explicitEnd) {
    return {
      startDate: explicitStart || '1970-01-01',
      endDate: explicitEnd || '2999-12-31',
    };
  }

  if (query.period === 'daily') {
    const target = (query.date || today).slice(0, 10);
    return { startDate: target, endDate: target };
  }
  if (query.period === 'weekly') {
    const end = (query.date || today).slice(0, 10);
    return { startDate: shiftDateString(end, -6), endDate: end };
  }
  if (query.period === 'monthly') {
    const monthPrefix = (query.month || today.slice(0, 7)).slice(0, 7);
    return { startDate: `${monthPrefix}-01`, endDate: `${monthPrefix}-31` };
  }
  if (query.period === 'yearly') {
    const yearPrefix = (query.year || today.slice(0, 4)).slice(0, 4);
    return { startDate: `${yearPrefix}-01-01`, endDate: `${yearPrefix}-12-31` };
  }

  return {
    startDate: '1970-01-01',
    endDate: '2999-12-31',
  };
}

export function isValidImageSource(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val === '') return true;
  if (val.startsWith('/src/assets/images/') && !val.includes('..')) return true;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
}
