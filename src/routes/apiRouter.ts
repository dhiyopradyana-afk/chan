import { Router } from 'express';
import { asc, desc, eq, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureSeeded } from '../db/seed.ts';
import { payments, users } from '../db/schema.ts';
import {
  getAdminOrOwnerCount,
  getOrCreateUser,
  getUserCount,
  normalizeUserRole,
  serializeUser,
} from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  clearAuthCookies,
  hashPassword,
  issueRefreshToken,
  loginLimiter,
  parseCookies,
  REFRESH_COOKIE_NAME,
  requireAuth,
  requireRole,
  resolveUserFromRequest,
  revokeRefreshToken,
  rotateRefreshToken,
  setAuthCookies,
  signAccessToken,
  verifyPassword,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  createCustomer,
  createService,
  deleteCustomer,
  deleteService,
  getCustomerById,
  getCustomerTransactions,
  getSettings,
  listCustomers,
  listNotifications,
  listServices,
  markAllNotificationsRead,
  markNotificationRead,
  updateCustomer,
  updateService,
  updateSettings,
} from '../services/catalogService.ts';
import {
  createExpense,
  createExpenseCategory,
  deleteExpense,
  deleteExpenseCategory,
  getExpenseById,
  listExpenseCategories,
  listExpenses,
  updateExpense,
  updateExpenseCategory,
} from '../services/expenseService.ts';
import {
  applyInventoryMovement,
  createInventoryItem,
  deleteInventoryItem,
  getInventoryById,
  listInventoryAndLogs,
  listLowStockItems,
  listMovements,
  updateInventoryItem,
} from '../services/inventoryService.ts';
import { getDashboardSummary, getFinancialReport } from '../services/reportService.ts';
import {
  checkAndCreateOverdueNotifications,
  createTransaction,
  deleteTransaction,
  generateNextInvoiceNumber,
  getTransactionById,
  listTransactions,
  recordTransactionPayment,
  updateTransaction,
  updateTransactionStatus,
} from '../services/transactionService.ts';
import { AppError, sendSuccess } from '../utils/apiResponse.ts';
import { getJakartaDateString, getJakartaDateTimeString, ORDER_STATUSES } from '../utils/laundryLogic.ts';
import {
  createTransactionSchema,
  createUserSchema,
  customerSchema,
  deleteExpenseCategorySchema,
  expenseCategorySchema,
  expenseSchema,
  firebaseLoginSchema,
  inventoryMovementSchema,
  inventorySchema,
  loginSchema,
  recordPaymentSchema,
  registerSchema,
  serviceSchema,
  settingsSchema,
  updateAccountSchema,
  updateTransactionSchema,
} from '../validators/schemas.ts';

export const apiRouter = Router();

// Ensure initial reference data exists lazily on first API call
apiRouter.use(async (_req, _res, next) => {
  try {
    await ensureSeeded();
    next();
  } catch (error) {
    next(error);
  }
});

function parseId(raw: string, label = 'ID'): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isFinite(id) || id <= 0) {
    throw new AppError(`${label} tidak valid.`, 400);
  }
  return id;
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

// ---------- AUTH ROUTES ----------

apiRouter.get('/auth/status', async (req, res, next) => {
  try {
    const [userCount, adminCount, user, shopSettings] = await Promise.all([
      getUserCount(),
      getAdminOrOwnerCount(),
      resolveUserFromRequest(req, res),
      getSettings(),
    ]);

    const needsSetup = userCount === 0;
    const hasExistingAdmin = adminCount > 0 || getEnvAdminPasscode().length > 0;

    sendSuccess(
      res,
      {
        needsSetup,
        hasExistingAdmin,
        authenticated: Boolean(user),
        user,
        shopPreview: {
          shop_name: shopSettings?.shop_name ?? 'Elsir Laundry',
          logo_url:
            shopSettings?.logo_url ?? '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
          whatsapp: shopSettings?.whatsapp ?? '081280009000',
        },
      },
      'Status autentikasi berhasil dimuat.'
    );
  } catch (error) {
    next(error);
  }
});

async function handleRegister(req: AuthenticatedRequest, res: import('express').Response, isInitialSetup: boolean) {
  const parsed = registerSchema.parse(req.body);
  const fullName = (parsed.full_name || parsed.name || '').trim();
  const cleanEmail = parsed.email?.trim().toLowerCase() || null;
  const cleanUsername =
    parsed.username?.trim().toLowerCase() ||
    (cleanEmail ? cleanEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '').slice(0, 32) : '');

  if (fullName.length < 2) {
    throw new AppError('Nama lengkap minimal 2 karakter.', 400);
  }
  if (!cleanUsername || cleanUsername.length < 3) {
    throw new AppError('Username atau email wajib diisi (minimal 3 karakter).', 400);
  }

  const totalUsers = await getUserCount();
  if (isInitialSetup && totalUsers > 0) {
    throw new AppError(
      'Akun awal sudah dibuat. Silakan masuk atau gunakan menu Daftar Akun Baru.',
      409
    );
  }

  let role = normalizeUserRole(parsed.role);
  if (totalUsers === 0 && (role === 'admin' || parsed.role === undefined)) {
    // Allow first account as owner/admin cleanly
    role = parsed.role ? normalizeUserRole(parsed.role) : 'owner';
  }

  if (!isInitialSetup && (role === 'admin' || role === 'owner')) {
    const existingAdmins = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(or(eq(users.role, 'admin'), eq(users.role, 'owner')));
    const envPasscode = getEnvAdminPasscode();

    if (existingAdmins.length > 0 || envPasscode.length > 0) {
      const secret = parsed.admin_auth_secret ?? '';
      const envOk = envPasscode.length > 0 && secret === envPasscode;
      let adminPwOk = false;
      if (!envOk && secret.length > 0) {
        for (const adm of existingAdmins) {
          if (await verifyPassword(secret, adm.passwordHash)) {
            adminPwOk = true;
            break;
          }
        }
      }
      if (!envOk && !adminPwOk) {
        throw new AppError(
          'Verifikasi Admin diperlukan. Masukkan password Admin/Owner aktif atau Kode Admin.',
          403
        );
      }
    }
  }

  const dupRows = await db
    .select({ id: users.id })
    .from(users)
    .where(
      cleanEmail
        ? or(eq(users.username, cleanUsername), eq(users.email, cleanEmail))
        : eq(users.username, cleanUsername)
    )
    .limit(1);

  if (dupRows.length > 0) {
    throw new AppError('Username atau email sudah terdaftar.', 409);
  }

  const passwordHash = await hashPassword(parsed.password);
  const inserted = await db
    .insert(users)
    .values({
      username: cleanUsername,
      name: fullName,
      email: cleanEmail,
      passwordHash,
      role,
    })
    .returning();

  const publicUser = serializeUser(inserted[0]);

  if (isInitialSetup && parsed.shop_name && parsed.shop_name.trim().length >= 2) {
    await updateSettings({ business_name: parsed.shop_name.trim() }, publicUser);
  }

  const accessToken = signAccessToken(publicUser);
  const refreshToken = await issueRefreshToken(publicUser);
  setAuthCookies(req, res, accessToken, refreshToken);

  sendSuccess(
    res,
    { user: publicUser, accessToken, refreshToken },
    'Akun berhasil didaftarkan.',
    201
  );
}

apiRouter.post('/auth/setup', loginLimiter, async (req, res, next) => {
  try {
    await handleRegister(req, res, true);
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/auth/register', loginLimiter, async (req, res, next) => {
  try {
    await handleRegister(req, res, false);
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/auth/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const identifier = (parsed.identifier || parsed.email || parsed.username || '')
      .trim()
      .toLowerCase();

    if (!identifier) {
      throw new AppError('Email atau username wajib diisi.', 400);
    }

    const found = await db
      .select()
      .from(users)
      .where(or(eq(users.username, identifier), eq(users.email, identifier)))
      .limit(1);

    if (found.length === 0) {
      throw new AppError('Email/username atau password salah.', 401);
    }

    const row = found[0];
    if (!row.passwordHash) {
      throw new AppError('Akun ini terdaftar via Google Sign-In. Silakan masuk dengan Google.', 401);
    }

    const valid = await verifyPassword(parsed.password, row.passwordHash);
    if (!valid) {
      throw new AppError('Email/username atau password salah.', 401);
    }

    const publicUser = serializeUser(row);
    const accessToken = signAccessToken(publicUser);
    const refreshToken = await issueRefreshToken(publicUser);
    setAuthCookies(req, res, accessToken, refreshToken);

    sendSuccess(res, { user: publicUser, accessToken, refreshToken }, 'Berhasil masuk.');
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/auth/firebase', loginLimiter, async (req, res, next) => {
  try {
    const { idToken } = firebaseLoginSchema.parse(req.body);
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = decoded.email || `${decoded.uid}@firebase.local`;
    const publicUser = await getOrCreateUser(decoded.uid, email, decoded.name);

    const accessToken = signAccessToken(publicUser);
    const refreshToken = await issueRefreshToken(publicUser);
    setAuthCookies(req, res, accessToken, refreshToken);

    sendSuccess(
      res,
      { user: publicUser, accessToken, refreshToken },
      'Login Google berhasil.'
    );
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/auth/refresh', loginLimiter, async (req, res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token =
      (typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null) ||
      cookies[REFRESH_COOKIE_NAME];

    if (!token) {
      throw new AppError('Refresh token tidak ditemukan.', 401);
    }

    const rotated = await rotateRefreshToken(token);
    if (!rotated) {
      clearAuthCookies(req, res);
      throw new AppError('Refresh token tidak valid atau kedaluwarsa.', 401);
    }

    setAuthCookies(req, res, rotated.accessToken, rotated.refreshToken);
    sendSuccess(res, rotated, 'Token berhasil diperbarui.');
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/auth/logout', async (req, res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token =
      (typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined) ||
      cookies[REFRESH_COOKIE_NAME];
    await revokeRefreshToken(token);
    clearAuthCookies(req, res);
    sendSuccess(res, { ok: true }, 'Berhasil keluar dari sistem.');
  } catch (error) {
    next(error);
  }
});

apiRouter.put('/auth/account', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    const parsed = updateAccountSchema.parse(req.body);
    const existingRows = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    if (existingRows.length === 0) {
      throw new AppError('Akun pengguna tidak ditemukan.', 404);
    }
    const existing = existingRows[0];

    const nextName = (parsed.full_name || parsed.name || existing.name).trim();
    const nextUsername = (parsed.username || existing.username).trim().toLowerCase();
    const nextEmail = parsed.email !== undefined ? parsed.email.trim().toLowerCase() : existing.email;

    const dup = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, nextUsername))
      .limit(1);
    if (dup.length > 0 && dup[0].id !== user.id) {
      throw new AppError('Username sudah digunakan akun lain.', 409);
    }

    let nextPasswordHash = existing.passwordHash;
    if (parsed.new_password) {
      if (existing.passwordHash) {
        if (!parsed.current_password || !(await verifyPassword(parsed.current_password, existing.passwordHash))) {
          throw new AppError('Password saat ini tidak sesuai.', 400);
        }
      }
      nextPasswordHash = await hashPassword(parsed.new_password);
    }

    const updated = await db
      .update(users)
      .set({
        name: nextName,
        username: nextUsername,
        email: nextEmail,
        passwordHash: nextPasswordHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    const publicUser = serializeUser(updated[0]);
    sendSuccess(res, { user: publicUser }, 'Profil akun berhasil diperbarui.');
  } catch (error) {
    next(error);
  }
});

// ---------- USER MANAGEMENT (OWNER / ADMIN) ----------

apiRouter.get('/users', requireAuth, requireRole('owner', 'admin'), async (_req, res, next) => {
  try {
    const rows = await db.select().from(users).orderBy(asc(users.id));
    sendSuccess(res, rows.map(serializeUser));
  } catch (error) {
    next(error);
  }
});

apiRouter.post(
  '/users',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createUserSchema.parse(req.body);
      const name = (parsed.full_name || parsed.name || '').trim();
      const email = parsed.email?.trim().toLowerCase() || null;
      const username =
        parsed.username?.trim().toLowerCase() ||
        (email ? email.split('@')[0].replace(/[^a-z0-9_.-]/g, '').slice(0, 32) : '');
      const role = normalizeUserRole(parsed.role);

      if (name.length < 2 || !username) {
        throw new AppError('Nama lengkap dan username/email wajib diisi.', 400);
      }

      if (role === 'owner' && req.user!.role !== 'owner') {
        throw new AppError('Hanya Owner yang dapat membuat akun Owner.', 403);
      }

      const dup = await db
        .select({ id: users.id })
        .from(users)
        .where(
          email
            ? or(eq(users.username, username), eq(users.email, email))
            : eq(users.username, username)
        )
        .limit(1);
      if (dup.length > 0) {
        throw new AppError('Username atau email sudah terdaftar.', 409);
      }

      const inserted = await db
        .insert(users)
        .values({
          username,
          name,
          email,
          passwordHash: await hashPassword(parsed.password),
          role,
        })
        .returning();

      sendSuccess(res, serializeUser(inserted[0]), 'Akun pengguna berhasil dibuat.', 201);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.delete(
  '/users/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'User ID');
      if (id === req.user!.id) {
        throw new AppError('Anda tidak dapat menghapus akun yang sedang aktif.', 400);
      }
      const target = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (target.length === 0) {
        throw new AppError('Akun pengguna tidak ditemukan.', 404);
      }
      if (target[0].role === 'owner') {
        if (req.user!.role !== 'owner') {
          throw new AppError('Hanya Owner yang dapat menghapus akun Owner.', 403);
        }
        const otherOwners = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, 'owner'));
        if (otherOwners.length <= 1) {
          throw new AppError('Tidak dapat menghapus akun Owner terakhir.', 400);
        }
      }
      await db.delete(users).where(eq(users.id, id));
      sendSuccess(res, { ok: true }, 'Akun pengguna berhasil dihapus.');
    } catch (error) {
      next(error);
    }
  }
);

// ---------- DASHBOARD & REPORTS ----------

apiRouter.get('/dashboard', requireAuth, async (_req, res, next) => {
  try {
    await checkAndCreateOverdueNotifications();
    const summary = await getDashboardSummary();
    sendSuccess(res, summary);
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/reports/dashboard', requireAuth, async (_req, res, next) => {
  try {
    const summary = await getDashboardSummary();
    sendSuccess(res, summary);
  } catch (error) {
    next(error);
  }
});

for (const period of ['daily', 'weekly', 'monthly', 'yearly'] as const) {
  apiRouter.get(`/reports/${period}`, requireAuth, async (req, res, next) => {
    try {
      const report = await getFinancialReport({
        period,
        start_date: typeof req.query.start_date === 'string' ? req.query.start_date : undefined,
        end_date: typeof req.query.end_date === 'string' ? req.query.end_date : undefined,
        date: typeof req.query.date === 'string' ? req.query.date : undefined,
        month: typeof req.query.month === 'string' ? req.query.month : undefined,
        year: typeof req.query.year === 'string' ? req.query.year : undefined,
      });
      sendSuccess(res, report);
    } catch (error) {
      next(error);
    }
  });
}

apiRouter.get('/reports/income', requireAuth, async (req, res, next) => {
  try {
    const report = await getFinancialReport({
      start_date: typeof req.query.start_date === 'string' ? req.query.start_date : undefined,
      end_date: typeof req.query.end_date === 'string' ? req.query.end_date : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    sendSuccess(res, {
      period: report.period,
      total_omzet: report.summary.total_omzet,
      total_pemasukan_kas: report.summary.total_pemasukan_kas,
      total_piutang: report.summary.total_piutang,
      breakdown_status_pembayaran: report.summary.breakdown_status_pembayaran,
      income_chart: report.income_chart,
    });
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/reports/expenses', requireAuth, async (req, res, next) => {
  try {
    const report = await getFinancialReport({
      start_date: typeof req.query.start_date === 'string' ? req.query.start_date : undefined,
      end_date: typeof req.query.end_date === 'string' ? req.query.end_date : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    sendSuccess(res, {
      period: report.period,
      total_pengeluaran: report.summary.total_pengeluaran,
      expense_by_category: report.expense_by_category,
      expense_chart: report.expense_chart,
    });
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/reports/profit', requireAuth, async (req, res, next) => {
  try {
    const report = await getFinancialReport({
      start_date: typeof req.query.start_date === 'string' ? req.query.start_date : undefined,
      end_date: typeof req.query.end_date === 'string' ? req.query.end_date : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    sendSuccess(res, {
      period: report.period,
      summary: report.summary,
      chart: report.chart,
    });
  } catch (error) {
    next(error);
  }
});

// ---------- SETTINGS ----------

apiRouter.get('/settings', requireAuth, async (_req, res, next) => {
  try {
    const s = await getSettings();
    sendSuccess(res, s);
  } catch (error) {
    next(error);
  }
});

apiRouter.put(
  '/settings',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = settingsSchema.parse(req.body);
      const updated = await updateSettings(parsed as Record<string, unknown>, req.user!);
      sendSuccess(res, updated, 'Pengaturan bisnis berhasil disimpan.');
    } catch (error) {
      next(error);
    }
  }
);

// ---------- SERVICES ----------

apiRouter.get('/services', requireAuth, async (_req, res, next) => {
  try {
    const list = await listServices();
    sendSuccess(res, list);
  } catch (error) {
    next(error);
  }
});

apiRouter.post(
  '/services',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = serviceSchema.parse(req.body);
      const created = await createService(parsed, req.user!);
      sendSuccess(res, created, 'Layanan baru berhasil ditambahkan.', 201);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.put(
  '/services/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Service ID');
      const parsed = serviceSchema.parse(req.body);
      const updated = await updateService(id, parsed, req.user!);
      sendSuccess(res, updated, 'Layanan berhasil diperbarui.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.delete(
  '/services/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Service ID');
      await deleteService(id, req.user!);
      sendSuccess(res, { ok: true }, 'Layanan berhasil dihapus.');
    } catch (error) {
      next(error);
    }
  }
);

// ---------- CUSTOMERS ----------

apiRouter.get('/customers', requireAuth, async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const rows = await listCustomers(search);
    sendSuccess(res, rows);
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/customers/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseId(req.params.id, 'Customer ID');
    const customer = await getCustomerById(id);
    sendSuccess(res, customer);
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/customers/:id/transactions', requireAuth, async (req, res, next) => {
  try {
    const id = parseId(req.params.id, 'Customer ID');
    const rows = await getCustomerTransactions(id);
    sendSuccess(res, rows);
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/customers', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = customerSchema.parse(req.body);
    const created = await createCustomer(parsed, req.user!);
    sendSuccess(res, created, 'Pelanggan baru berhasil ditambahkan.', 201);
  } catch (error) {
    next(error);
  }
});

apiRouter.put('/customers/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = parseId(req.params.id, 'Customer ID');
    const parsed = customerSchema.parse(req.body);
    const updated = await updateCustomer(id, parsed, req.user!);
    sendSuccess(res, updated, 'Data pelanggan berhasil diperbarui.');
  } catch (error) {
    next(error);
  }
});

apiRouter.delete(
  '/customers/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Customer ID');
      await deleteCustomer(id, req.user!);
      sendSuccess(res, { ok: true }, 'Pelanggan berhasil dihapus.');
    } catch (error) {
      next(error);
    }
  }
);

// ---------- TRANSACTIONS & PAYMENTS ----------

apiRouter.get('/transactions/next-invoice', requireAuth, async (_req, res, next) => {
  try {
    const today = getJakartaDateString();
    const invoiceNumber = await generateNextInvoiceNumber(today);
    sendSuccess(res, {
      invoice_number: invoiceNumber,
      transaction_date: getJakartaDateTimeString(),
      transaction_day: today,
    });
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/transactions', requireAuth, async (req, res, next) => {
  try {
    const rows = await listTransactions({
      from:
        typeof req.query.start_date === 'string'
          ? req.query.start_date
          : typeof req.query.from === 'string'
          ? req.query.from
          : undefined,
      to:
        typeof req.query.end_date === 'string'
          ? req.query.end_date
          : typeof req.query.to === 'string'
          ? req.query.to
          : undefined,
      orderStatus: typeof req.query.order_status === 'string' ? req.query.order_status : undefined,
      paymentStatus:
        typeof req.query.payment_status === 'string' ? req.query.payment_status : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    sendSuccess(res, rows);
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/transactions/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseId(req.params.id, 'Transaction ID');
    const tx = await getTransactionById(id);
    sendSuccess(res, tx);
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/transactions', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createTransactionSchema.parse(req.body);
    const created = await createTransaction(parsed, req.user!);
    sendSuccess(res, created, 'Transaksi laundry berhasil dibuat.', 201);
  } catch (error) {
    next(error);
  }
});

apiRouter.put('/transactions/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = parseId(req.params.id, 'Transaction ID');
    const parsed = updateTransactionSchema.parse(req.body);
    const updated = await updateTransaction(id, parsed as Record<string, unknown>, req.user!);
    sendSuccess(res, updated, 'Transaksi berhasil diperbarui.');
  } catch (error) {
    next(error);
  }
});

apiRouter.patch(
  '/transactions/:id/status',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Transaction ID');
      const orderStatus = String(req.body?.order_status ?? '');
      if (!ORDER_STATUSES.includes(orderStatus as (typeof ORDER_STATUSES)[number])) {
        throw new AppError('Status pengerjaan tidak valid.', 400);
      }
      const updated = await updateTransactionStatus(id, orderStatus, req.user!);
      sendSuccess(res, updated, 'Status cucian berhasil diperbarui.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.patch(
  '/transactions/:id/payment',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Transaction ID');
      const parsed = recordPaymentSchema.parse(req.body);
      const updated = await recordTransactionPayment(id, parsed, req.user!);
      sendSuccess(res, updated, 'Pembayaran berhasil diperbarui.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.post(
  '/transactions/:id/payments',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Transaction ID');
      const parsed = recordPaymentSchema.parse(req.body);
      const updated = await recordTransactionPayment(id, parsed, req.user!);
      sendSuccess(res, updated, 'Pembayaran berhasil dicatat.', 201);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.delete(
  '/transactions/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Transaction ID');
      await deleteTransaction(id, req.user!);
      sendSuccess(res, { ok: true }, 'Transaksi berhasil dihapus.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.get('/payments', requireAuth, async (_req, res, next) => {
  try {
    const rows = await db.select().from(payments).orderBy(desc(payments.id)).limit(200);
    sendSuccess(
      res,
      rows.map((p) => ({
        id: p.id,
        transaction_id: p.transactionId,
        amount: p.amount,
        payment_method: p.paymentMethod,
        payment_date: p.paymentDate,
        reference_number: p.referenceNumber,
        notes: p.notes,
        user_id: p.userId,
        created_at:
          p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt),
      }))
    );
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/payments', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const txId = parseId(String(req.body?.transaction_id ?? ''), 'Transaction ID');
    const parsed = recordPaymentSchema.parse(req.body);
    const updated = await recordTransactionPayment(txId, parsed, req.user!);
    sendSuccess(res, updated, 'Pembayaran berhasil dicatat.', 201);
  } catch (error) {
    next(error);
  }
});

// ---------- EXPENSE CATEGORIES & EXPENSES ----------

apiRouter.get('/expense-categories', requireAuth, async (req, res, next) => {
  try {
    const includeInactive = req.query.include_inactive === 'true';
    const rows = await listExpenseCategories(includeInactive);
    sendSuccess(res, rows);
  } catch (error) {
    next(error);
  }
});

apiRouter.post(
  '/expense-categories',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req, res, next) => {
    try {
      const parsed = expenseCategorySchema.parse(req.body);
      const created = await createExpenseCategory(parsed);
      sendSuccess(res, created, 'Kategori pengeluaran berhasil ditambahkan.', 201);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.put(
  '/expense-categories/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req, res, next) => {
    try {
      const id = parseId(req.params.id, 'Category ID');
      const parsed = expenseCategorySchema.parse(req.body);
      const updated = await updateExpenseCategory(id, parsed);
      sendSuccess(res, updated, 'Kategori pengeluaran berhasil diperbarui.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.delete(
  '/expense-categories/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req, res, next) => {
    try {
      const id = parseId(req.params.id, 'Category ID');
      const parsed = deleteExpenseCategorySchema.parse(req.body ?? {});
      const result = await deleteExpenseCategory(id, {
        replacement_category_id:
          parsed.replacement_category_id ??
          (req.query.replacement_category_id
            ? Number(req.query.replacement_category_id)
            : undefined),
        deactivate: parsed.deactivate || req.query.deactivate === 'true',
      });
      sendSuccess(res, result, 'Kategori pengeluaran berhasil diproses.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.get(
  '/expenses',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req, res, next) => {
    try {
      const rows = await listExpenses({
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        start_date: typeof req.query.start_date === 'string' ? req.query.start_date : undefined,
        end_date: typeof req.query.end_date === 'string' ? req.query.end_date : undefined,
        period:
          req.query.period === 'daily' ||
          req.query.period === 'weekly' ||
          req.query.period === 'monthly' ||
          req.query.period === 'yearly'
            ? req.query.period
            : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        category_id: req.query.category_id ? Number(req.query.category_id) : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        item_name: typeof req.query.item_name === 'string' ? req.query.item_name : undefined,
      });
      sendSuccess(res, rows);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.get(
  '/expenses/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req, res, next) => {
    try {
      const id = parseId(req.params.id, 'Expense ID');
      const row = await getExpenseById(id);
      sendSuccess(res, row);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.post(
  '/expenses',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = expenseSchema.parse(req.body);
      const created = await createExpense(parsed, req.user!);
      sendSuccess(res, created, 'Pengeluaran berhasil dicatat.', 201);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.put(
  '/expenses/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Expense ID');
      const updated = await updateExpense(id, req.body ?? {}, req.user!);
      sendSuccess(res, updated, 'Pengeluaran berhasil diperbarui.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.delete(
  '/expenses/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Expense ID');
      await deleteExpense(id, req.user!);
      sendSuccess(res, { ok: true }, 'Pengeluaran berhasil dihapus.');
    } catch (error) {
      next(error);
    }
  }
);

// ---------- INVENTORY ----------

apiRouter.get('/inventory', requireAuth, async (_req, res, next) => {
  try {
    const data = await listInventoryAndLogs();
    sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/inventory/low-stock', requireAuth, async (_req, res, next) => {
  try {
    const items = await listLowStockItems();
    sendSuccess(res, items);
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/inventory/movements', requireAuth, async (req, res, next) => {
  try {
    const invId = req.query.inventory_id ? parseId(String(req.query.inventory_id), 'Inventory ID') : undefined;
    const rows = await listMovements(invId);
    sendSuccess(res, rows);
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/inventory/stock-in', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = inventoryMovementSchema.parse(req.body);
    const invId = parsed.inventory_id ?? parseId(String(req.body?.item_id ?? ''), 'Inventory ID');
    const updated = await applyInventoryMovement(
      invId,
      { ...parsed, movement_type: 'IN' },
      req.user!
    );
    sendSuccess(res, updated, 'Barang masuk berhasil dicatat.');
  } catch (error) {
    next(error);
  }
});

apiRouter.post('/inventory/stock-out', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = inventoryMovementSchema.parse(req.body);
    const invId = parsed.inventory_id ?? parseId(String(req.body?.item_id ?? ''), 'Inventory ID');
    const updated = await applyInventoryMovement(
      invId,
      { ...parsed, movement_type: 'OUT' },
      req.user!
    );
    sendSuccess(res, updated, 'Barang keluar berhasil dicatat.');
  } catch (error) {
    next(error);
  }
});

apiRouter.get('/inventory/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseId(req.params.id, 'Inventory ID');
    const item = await getInventoryById(id);
    sendSuccess(res, item);
  } catch (error) {
    next(error);
  }
});

apiRouter.post(
  '/inventory',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = inventorySchema.parse(req.body);
      const created = await createInventoryItem(parsed, req.user!);
      sendSuccess(res, created, 'Barang persediaan berhasil ditambahkan.', 201);
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.put(
  '/inventory/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Inventory ID');
      const updated = await updateInventoryItem(id, req.body ?? {}, req.user!);
      sendSuccess(res, updated, 'Data barang persediaan diperbarui.');
    } catch (error) {
      next(error);
    }
  }
);

apiRouter.post('/inventory/:id/adjust', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = parseId(req.params.id, 'Inventory ID');
    const parsed = inventoryMovementSchema.parse(req.body);
    const updated = await applyInventoryMovement(id, parsed, req.user!);
    sendSuccess(res, updated, 'Mutasi stok berhasil dicatat.');
  } catch (error) {
    next(error);
  }
});

apiRouter.delete(
  '/inventory/:id',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = parseId(req.params.id, 'Inventory ID');
      await deleteInventoryItem(id, req.user!);
      sendSuccess(res, { ok: true }, 'Barang berhasil dihapus.');
    } catch (error) {
      next(error);
    }
  }
);

// ---------- NOTIFICATIONS ----------

apiRouter.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const onlyUnread = req.query.unread === 'true';
    const rows = await listNotifications(onlyUnread);
    sendSuccess(res, rows);
  } catch (error) {
    next(error);
  }
});

apiRouter.patch('/notifications/read-all', requireAuth, async (_req, res, next) => {
  try {
    const result = await markAllNotificationsRead();
    sendSuccess(res, result, 'Semua notifikasi ditandai sudah dibaca.');
  } catch (error) {
    next(error);
  }
});

apiRouter.patch('/notifications/:id/read', requireAuth, async (req, res, next) => {
  try {
    const id = parseId(req.params.id, 'Notification ID');
    const updated = await markNotificationRead(id);
    sendSuccess(res, updated, 'Notifikasi ditandai sudah dibaca.');
  } catch (error) {
    next(error);
  }
});

// Keep reference to ne so imports stay clean if extended
void ne;
