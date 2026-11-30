import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, sendError } from '../utils/apiResponse.ts';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof ZodError) {
    const firstMsg = err.issues[0]?.message || 'Validasi data gagal.';
    sendError(res, firstMsg, 400, err.issues);
    return;
  }

  if (err instanceof AppError) {
    sendError(res, err.message, err.status, err.errors);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 'Format JSON tidak valid.', 400);
    return;
  }

  console.error('Unhandled server error:', err);
  const safeMessage =
    err instanceof Error && err.message && !err.message.toLowerCase().includes('sql')
      ? err.message
      : 'Terjadi kesalahan pada server. Silakan coba lagi.';
  sendError(res, safeMessage, 500);
}
