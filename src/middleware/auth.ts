import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { refreshTokens, users } from '../db/schema.ts';
import {
  getOrCreateUser,
  normalizeUserRole,
  serializeUser,
  type PublicUser,
  type UserRole,
} from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { sendError } from '../utils/apiResponse.ts';

export const ACCESS_COOKIE_NAME = 'elsir_access';
export const REFRESH_COOKIE_NAME = 'elsir_refresh';

declare global {
  var _elsirJwtAccessKey: string | undefined;
  var _elsirJwtRefreshKey: string | undefined;
}

function getAccessSecret(): string {
  const envVal = process.env.JWT_ACCESS_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (envVal && envVal.length >= 16) return envVal;
  if (!global._elsirJwtAccessKey) {
    global._elsirJwtAccessKey = crypto.randomBytes(32).toString('hex');
  }
  return global._elsirJwtAccessKey;
}

function getRefreshSecret(): string {
  const envVal = process.env.JWT_REFRESH_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (envVal && envVal.length >= 16) return `${envVal}:refresh`;
  if (!global._elsirJwtRefreshKey) {
    global._elsirJwtRefreshKey = crypto.randomBytes(32).toString('hex');
  }
  return global._elsirJwtRefreshKey;
}

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

interface JwtAccessPayload {
  sub: number;
  username: string;
  role: UserRole;
  type: 'access';
}

interface JwtRefreshPayload {
  sub: number;
  jti: string;
  type: 'refresh';
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash) return false;
  return bcrypt.compare(password, storedHash);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(user: PublicUser): string {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      role: user.role,
      type: 'access',
    } satisfies JwtAccessPayload,
    getAccessSecret(),
    { expiresIn: '2h' }
  );
}

export async function issueRefreshToken(user: PublicUser): Promise<string> {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      sub: user.id,
      jti,
      type: 'refresh',
    } satisfies JwtRefreshPayload,
    getRefreshSecret(),
    { expiresIn: '7d' }
  );

  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.insert(refreshTokens).values({
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt,
  });

  return token;
}

export async function rotateRefreshToken(rawToken: string): Promise<{
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
} | null> {
  try {
    const decoded = jwt.verify(rawToken, getRefreshSecret()) as unknown as JwtRefreshPayload;
    if (!decoded || decoded.type !== 'refresh' || !decoded.sub) return null;

    const tokenHash = hashToken(rawToken);
    const stored = await db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date())
        )
      )
      .limit(1);

    if (stored.length === 0) return null;

    const userRows = await db.select().from(users).where(eq(users.id, decoded.sub)).limit(1);
    if (userRows.length === 0) return null;

    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, stored[0].id));

    const publicUser = serializeUser(userRows[0]);
    const accessToken = signAccessToken(publicUser);
    const refreshToken = await issueRefreshToken(publicUser);
    return { user: publicUser, accessToken, refreshToken };
  } catch {
    return null;
  }
}

export async function revokeRefreshToken(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  try {
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.tokenHash, hashToken(rawToken)));
  } catch {
    // ignore cleanup error
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

function buildCookieString(name: string, value: string, maxAgeSeconds: number, https: boolean): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (https) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setAuthCookies(
  req: Request,
  res: Response,
  accessToken: string,
  refreshToken: string
): void {
  const https = isHttpsRequest(req);
  res.setHeader('Set-Cookie', [
    buildCookieString(ACCESS_COOKIE_NAME, accessToken, 2 * 60 * 60, https),
    buildCookieString(REFRESH_COOKIE_NAME, refreshToken, 7 * 24 * 60 * 60, https),
  ]);
}

export function clearAuthCookies(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  res.setHeader('Set-Cookie', [
    buildCookieString(ACCESS_COOKIE_NAME, '', 0, https),
    buildCookieString(REFRESH_COOKIE_NAME, '', 0, https),
  ]);
}

export async function resolveUserFromRequest(
  req: Request,
  res?: Response
): Promise<PublicUser | null> {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const cookies = parseCookies(req.headers.cookie);
  const accessCookie = cookies[ACCESS_COOKIE_NAME];

  const candidateToken = bearerToken || accessCookie;
  if (candidateToken) {
    // 1. Try local JWT Access Token
    try {
      const payload = jwt.verify(candidateToken, getAccessSecret()) as unknown as JwtAccessPayload;
      if (payload && payload.type === 'access' && payload.sub) {
        const rows = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
        if (rows.length > 0) {
          return serializeUser(rows[0]);
        }
      }
    } catch {
      // Not a valid local JWT — fall through to Firebase ID Token if Bearer was passed
    }

    // 2. Try Firebase ID Token (when passed via Authorization: Bearer)
    if (bearerToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        const email = decoded.email || `${decoded.uid}@firebase.local`;
        return await getOrCreateUser(decoded.uid, email, decoded.name);
      } catch {
        // invalid token
      }
    }
  }

  // 3. Auto-rotate if valid refresh cookie exists
  const refreshCookie = cookies[REFRESH_COOKIE_NAME];
  if (refreshCookie) {
    const rotated = await rotateRefreshToken(refreshCookie);
    if (rotated) {
      if (res) {
        setAuthCookies(req, res, rotated.accessToken, rotated.refreshToken);
      }
      return rotated.user;
    }
  }

  return null;
}

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = await resolveUserFromRequest(req, res);
    if (!user) {
      sendError(res, 'Sesi login telah berakhir. Silakan masuk kembali.', 401);
      return;
    }
    req.user = user;
    next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    sendError(res, 'Gagal memverifikasi sesi login.', 401);
  }
};

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      sendError(res, 'Autentikasi diperlukan.', 401);
      return;
    }
    const role = normalizeUserRole(req.user.role);
    if (!allowedRoles.includes(role)) {
      sendError(res, 'Anda tidak memiliki hak akses untuk tindakan ini.', 403);
      return;
    }
    next();
  };
}

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.',
    error: 'Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.',
  },
});
