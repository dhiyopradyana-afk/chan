import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { db, generateInvoiceNumber, initDatabase } from './server/db.ts';
import {
  clearSessionCookie,
  getEnvAdminPasscode,
  getUserCount,
  hashPassword,
  requireAuth,
  resolveSessionUser,
  safeCompareSecret,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  calculateOrderAmounts,
  getJakartaDateString,
  getJakartaDateTimeString,
  isValidWhatsAppNumber,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
} from './src/utils/laundryLogic.ts';
import type { OrderStatus, PaymentStatus } from './src/types.ts';

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

function isValidImageSource(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val === '') return true;
  if (val.startsWith('/src/assets/images/') && !val.includes('..')) return true;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
}

function formatSettingsRow(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  let payment_methods: string[] = ['Tunai', 'Transfer', 'QRIS'];
  let units: string[] = ['kg', 'pcs', 'pasang', 'meter'];
  try {
    payment_methods = JSON.parse(String(row.payment_methods_json ?? '[]'));
  } catch {
    // keep default
  }
  try {
    units = JSON.parse(String(row.units_json ?? '[]'));
  } catch {
    // keep default
  }
  return {
    id: Number(row.id),
    shop_name: String(row.shop_name),
    logo_url: String(row.logo_url),
    address: String(row.address),
    whatsapp: String(row.whatsapp),
    receipt_header: String(row.receipt_header),
    receipt_footer: String(row.receipt_footer),
    payment_methods,
    units,
    updated_at: String(row.updated_at),
  };
}

// ---------- AUTH ROUTES ----------

app.get('/api/auth/status', (req, res) => {
  const userCount = getUserCount();
  const hasEnvPasscode = getEnvAdminPasscode().length > 0;
  const needsSetup = userCount === 0 && !hasEnvPasscode;
  const adminRow = db
    .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'")
    .get() as { count: number };
  const hasExistingAdmin = adminRow.count > 0 || hasEnvPasscode;
  const user = resolveSessionUser(req);
  const settings = db
    .prepare('SELECT shop_name, logo_url, whatsapp FROM settings WHERE id = 1')
    .get() as { shop_name: string; logo_url: string; whatsapp: string } | undefined;

  res.json({
    needsSetup,
    hasExistingAdmin,
    authenticated: Boolean(user),
    user,
    shopPreview: settings ?? {
      shop_name: 'Elsir Laundry',
      logo_url: '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
      whatsapp: '081280009000',
    },
  });
});

app.post('/api/auth/setup', (req, res) => {
  if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
    res.status(403).json({ error: 'Permintaan tidak terverifikasi.' });
    return;
  }
  if (getUserCount() > 0 || getEnvAdminPasscode().length > 0) {
    res.status(409).json({ error: 'Akun awal sudah dibuat. Silakan login atau daftar melalui menu Daftar Akun Baru.' });
    return;
  }

  const fullName = String(req.body?.full_name ?? '').trim();
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const shopName = String(req.body?.shop_name ?? '').trim();
  const role: 'admin' | 'kasir' = req.body?.role === 'kasir' ? 'kasir' : 'admin';

  if (fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    return;
  }
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, atau garis bawah).' });
    return;
  }
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }

  const now = getJakartaDateTimeString();
  const passwordHash = hashPassword(password);

  const createdUser = db.transaction(() => {
    const count = getUserCount();
    if (count > 0) {
      throw new Error('ALREADY_SETUP');
    }
    const info = db
      .prepare('INSERT INTO users (username, full_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(username, fullName, role, passwordHash, now);

    if (shopName.length >= 2) {
      db.prepare('UPDATE settings SET shop_name = ?, updated_at = ? WHERE id = 1').run(shopName, now);
    }

    return {
      id: Number(info.lastInsertRowid),
      username,
      full_name: fullName,
      role,
    };
  })();

  setSessionCookie(res, createdUser);
  res.status(201).json({ user: createdUser });
});

app.post('/api/auth/register', (req, res) => {
  if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
    res.status(403).json({ error: 'Permintaan tidak terverifikasi.' });
    return;
  }

  const fullName = String(req.body?.full_name ?? '').trim();
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const rawRole = String(req.body?.role ?? 'kasir').trim().toLowerCase();
  const adminAuthSecret = String(req.body?.admin_auth_secret ?? '');

  if (rawRole !== 'admin' && rawRole !== 'kasir') {
    res.status(400).json({ error: 'Peran akun harus Admin atau Kasir.' });
    return;
  }
  const role: 'admin' | 'kasir' = rawRole;

  if (fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    return;
  }
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, atau garis bawah).' });
    return;
  }
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }

  if (role === 'admin') {
    const existingAdmins = db
      .prepare("SELECT id, password_hash FROM users WHERE role = 'admin'")
      .all() as Array<{ id: number; password_hash: string }>;
    const envPasscode = getEnvAdminPasscode();

    if (existingAdmins.length > 0 || envPasscode.length > 0) {
      const envOk = envPasscode.length > 0 && safeCompareSecret(adminAuthSecret, envPasscode);
      const adminPwOk =
        adminAuthSecret.length > 0 &&
        existingAdmins.some((admin) => verifyPassword(adminAuthSecret, admin.password_hash));

      if (!envOk && !adminPwOk) {
        res.status(403).json({
          error:
            'Verifikasi Admin diperlukan. Masukkan password Admin aktif atau Kode Admin untuk membuat akun Admin baru.',
        });
        return;
      }
    }
  }

  const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existingUser) {
    res.status(409).json({ error: 'Username sudah terdaftar. Gunakan username lain.' });
    return;
  }

  const now = getJakartaDateTimeString();
  const passwordHash = hashPassword(password);

  const info = db
    .prepare('INSERT INTO users (username, full_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(username, fullName, role, passwordHash, now);

  const createdUser = {
    id: Number(info.lastInsertRowid),
    username,
    full_name: fullName,
    role,
  };

  setSessionCookie(res, createdUser);
  res.status(201).json({ user: createdUser });
});

app.post('/api/auth/login', (req, res) => {
  if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
    res.status(403).json({ error: 'Permintaan tidak terverifikasi.' });
    return;
  }

  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const envPasscode = getEnvAdminPasscode();
  if (envPasscode && username === 'admin' && password === envPasscode) {
    const adminUser = {
      id: 0,
      username: 'admin',
      full_name: 'Administrator',
      role: 'admin' as const,
    };
    setSessionCookie(res, adminUser);
    res.json({ user: adminUser });
    return;
  }

  const row = db
    .prepare('SELECT id, username, full_name, role, password_hash FROM users WHERE username = ?')
    .get(username) as
    | { id: number; username: string; full_name: string; role: 'admin' | 'kasir'; password_hash: string }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  const user = {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
  };
  setSessionCookie(res, user);
  res.json({ user });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.put('/api/auth/account', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  if (user.id === 0) {
    res.status(400).json({ error: 'Akun override environment tidak dapat diubah dari halaman ini.' });
    return;
  }

  const fullName = String(req.body?.full_name ?? '').trim();
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const currentPassword = String(req.body?.current_password ?? '');
  const newPassword = String(req.body?.new_password ?? '');

  if (fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    return;
  }
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, atau garis bawah).' });
    return;
  }

  const existing = db
    .prepare('SELECT id, password_hash FROM users WHERE id = ?')
    .get(user.id) as { id: number; password_hash: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
    return;
  }

  const duplicateUsername = db
    .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
    .get(username, user.id) as { id: number } | undefined;

  if (duplicateUsername) {
    res.status(409).json({ error: 'Username sudah digunakan akun lain.' });
    return;
  }

  let nextHash = existing.password_hash;
  if (newPassword) {
    if (!currentPassword || !verifyPassword(currentPassword, existing.password_hash)) {
      res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 100) {
      res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
      return;
    }
    nextHash = hashPassword(newPassword);
  }

  db.prepare('UPDATE users SET full_name = ?, username = ?, password_hash = ? WHERE id = ?').run(
    fullName,
    username,
    nextHash,
    user.id
  );

  const updated = {
    id: user.id,
    username,
    full_name: fullName,
    role: user.role,
  };
  setSessionCookie(res, updated);
  res.json({ user: updated });
});

app.get('/api/users', requireAuth, (_req, res) => {
  const users = db
    .prepare('SELECT id, username, full_name, role, created_at FROM users ORDER BY id ASC')
    .all();
  res.json(users);
});

app.post('/api/users', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Hanya Admin yang dapat menambah pengguna baru.' });
    return;
  }

  const fullName = String(req.body?.full_name ?? '').trim();
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const role = req.body?.role === 'admin' ? 'admin' : 'kasir';

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    return;
  }
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah).' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }

  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (exists) {
    res.status(409).json({ error: 'Username sudah terdaftar.' });
    return;
  }

  const now = getJakartaDateTimeString();
  const info = db
    .prepare('INSERT INTO users (username, full_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(username, fullName, role, hashPassword(password), now);

  const created = db
    .prepare('SELECT id, username, full_name, role, created_at FROM users WHERE id = ?')
    .get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.delete('/api/users/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Hanya Admin yang dapat menghapus akun.' });
    return;
  }
  const id = Number(req.params.id);
  if (id === req.user.id) {
    res.status(400).json({ error: 'Anda tidak dapat menghapus akun yang sedang aktif.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- SETTINGS ROUTES ----------

app.get('/api/settings', requireAuth, (_req, res) => {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as Record<string, unknown> | undefined;
  res.json(formatSettingsRow(row));
});

app.put('/api/settings', requireAuth, (req, res) => {
  const shopName = String(req.body?.shop_name ?? '').trim();
  const logoUrl = String(req.body?.logo_url ?? '').trim();
  const address = String(req.body?.address ?? '').trim();
  const whatsapp = String(req.body?.whatsapp ?? '').trim();
  const receiptHeader = String(req.body?.receipt_header ?? '').trim();
  const receiptFooter = String(req.body?.receipt_footer ?? '').trim();
  const paymentMethods = Array.isArray(req.body?.payment_methods)
    ? req.body.payment_methods.map((m: unknown) => String(m).trim()).filter(Boolean)
    : ['Tunai', 'Transfer', 'QRIS'];
  const units = Array.isArray(req.body?.units)
    ? req.body.units.map((u: unknown) => String(u).trim()).filter(Boolean)
    : ['kg', 'pcs', 'pasang', 'meter'];

  if (shopName.length < 2 || shopName.length > 100) {
    res.status(400).json({ error: 'Nama usaha laundry wajib diisi (2–100 karakter).' });
    return;
  }
  if (!isValidImageSource(logoUrl)) {
    res.status(400).json({ error: 'Format logo tidak valid. Gunakan file gambar PNG/JPG/WEBP.' });
    return;
  }
  if (whatsapp && !isValidWhatsAppNumber(whatsapp)) {
    res.status(400).json({ error: 'Nomor WhatsApp usaha tidak valid (minimal 9 digit).' });
    return;
  }
  if (paymentMethods.length === 0) {
    res.status(400).json({ error: 'Minimal harus ada 1 metode pembayaran.' });
    return;
  }
  if (units.length === 0) {
    res.status(400).json({ error: 'Minimal harus ada 1 satuan barang/layanan.' });
    return;
  }

  const now = getJakartaDateTimeString();
  db.prepare(
    `UPDATE settings SET
      shop_name = ?, logo_url = ?, address = ?, whatsapp = ?,
      receipt_header = ?, receipt_footer = ?, payment_methods_json = ?, units_json = ?, updated_at = ?
     WHERE id = 1`
  ).run(
    shopName,
    logoUrl || '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
    address,
    whatsapp,
    receiptHeader,
    receiptFooter,
    JSON.stringify(paymentMethods),
    JSON.stringify(units),
    now
  );

  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as Record<string, unknown>;
  res.json(formatSettingsRow(row));
});

// ---------- SERVICES ROUTES ----------

app.get('/api/services', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM services ORDER BY id ASC').all();
  res.json(rows);
});

app.post('/api/services', requireAuth, (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const price = Math.round(Number(req.body?.price));
  const unit = String(req.body?.unit ?? '').trim();
  const estimatedDuration = String(req.body?.estimated_duration ?? '').trim();
  const isActive = req.body?.is_active === 0 ? 0 : 1;

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Nama layanan wajib diisi (2–80 karakter).' });
    return;
  }
  if (!Number.isFinite(price) || price < 0) {
    res.status(400).json({ error: 'Harga layanan tidak valid.' });
    return;
  }
  if (!unit) {
    res.status(400).json({ error: 'Satuan harga wajib diisi.' });
    return;
  }
  if (!estimatedDuration) {
    res.status(400).json({ error: 'Estimasi waktu pengerjaan wajib diisi.' });
    return;
  }

  const now = getJakartaDateTimeString();
  const info = db
    .prepare(
      'INSERT INTO services (name, price, unit, estimated_duration, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(name, price, unit, estimatedDuration, isActive, now);

  const created = db.prepare('SELECT * FROM services WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.put('/api/services/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM services WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Layanan tidak ditemukan.' });
    return;
  }

  const name = String(req.body?.name ?? '').trim();
  const price = Math.round(Number(req.body?.price));
  const unit = String(req.body?.unit ?? '').trim();
  const estimatedDuration = String(req.body?.estimated_duration ?? '').trim();
  const isActive = req.body?.is_active === 0 ? 0 : 1;

  if (name.length < 2 || !Number.isFinite(price) || price < 0 || !unit || !estimatedDuration) {
    res.status(400).json({ error: 'Lengkapi seluruh data layanan dengan nilai yang valid.' });
    return;
  }

  db.prepare(
    'UPDATE services SET name = ?, price = ?, unit = ?, estimated_duration = ?, is_active = ? WHERE id = ?'
  ).run(name, price, unit, estimatedDuration, isActive, id);

  const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/services/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- CUSTOMERS ROUTES ----------

app.get('/api/customers', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT
        c.*,
        COUNT(t.id) AS total_transactions,
        COALESCE(SUM(t.paid_amount), 0) AS total_spend,
        COALESCE(SUM(t.remaining_amount), 0) AS total_unpaid
      FROM customers c
      LEFT JOIN transactions t ON t.customer_id = c.id
      GROUP BY c.id
      ORDER BY c.id DESC
    `)
    .all();
  res.json(rows);
});

app.get('/api/customers/:id/transactions', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const rows = db
    .prepare('SELECT * FROM transactions WHERE customer_id = ? ORDER BY transaction_date DESC, id DESC')
    .all(id);
  res.json(rows);
});

app.post('/api/customers', requireAuth, (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const whatsapp = String(req.body?.whatsapp ?? '').trim();
  const address = String(req.body?.address ?? '').trim();
  const notes = String(req.body?.notes ?? '').trim();

  if (name.length < 2) {
    res.status(400).json({ error: 'Nama pelanggan minimal 2 karakter.' });
    return;
  }
  if (!isValidWhatsAppNumber(whatsapp)) {
    res.status(400).json({ error: 'Nomor WhatsApp pelanggan tidak valid (9–15 digit).' });
    return;
  }

  const now = getJakartaDateTimeString();
  const info = db
    .prepare('INSERT INTO customers (name, whatsapp, address, notes, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(name, whatsapp, address, notes, now);

  const created = db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.put('/api/customers/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    return;
  }

  const name = String(req.body?.name ?? '').trim();
  const whatsapp = String(req.body?.whatsapp ?? '').trim();
  const address = String(req.body?.address ?? '').trim();
  const notes = String(req.body?.notes ?? '').trim();

  if (name.length < 2 || !isValidWhatsAppNumber(whatsapp)) {
    res.status(400).json({ error: 'Nama dan nomor WhatsApp pelanggan wajib valid.' });
    return;
  }

  db.prepare('UPDATE customers SET name = ?, whatsapp = ?, address = ?, notes = ? WHERE id = ?').run(
    name,
    whatsapp,
    address,
    notes,
    id
  );

  const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/customers/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- TRANSACTIONS ROUTES ----------

app.get('/api/transactions/next-invoice', requireAuth, (_req, res) => {
  const today = getJakartaDateString();
  res.json({
    invoice_number: generateInvoiceNumber(today),
    transaction_date: getJakartaDateTimeString(),
    transaction_day: today,
  });
});

app.get('/api/transactions', requireAuth, (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';
  const orderStatus = typeof req.query.order_status === 'string' ? req.query.order_status : '';
  const paymentStatus = typeof req.query.payment_status === 'string' ? req.query.payment_status : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (from) {
    clauses.push('transaction_day >= ?');
    params.push(from);
  }
  if (to) {
    clauses.push('transaction_day <= ?');
    params.push(to);
  }
  if (orderStatus) {
    clauses.push('order_status = ?');
    params.push(orderStatus);
  }
  if (paymentStatus) {
    clauses.push('payment_status = ?');
    params.push(paymentStatus);
  }
  if (search) {
    clauses.push('(LOWER(invoice_number) LIKE ? OR LOWER(customer_name) LIKE ? OR customer_whatsapp LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM transactions ${whereSql} ORDER BY transaction_date DESC, id DESC`)
    .all(...params);
  res.json(rows);
});

app.post('/api/transactions', requireAuth, (req: AuthenticatedRequest, res) => {
  const customerIdRaw = req.body?.customer_id;
  const customerName = String(req.body?.customer_name ?? '').trim();
  const customerWhatsapp = String(req.body?.customer_whatsapp ?? '').trim();
  const customerAddress = String(req.body?.customer_address ?? '').trim();
  const quantity = Number(req.body?.quantity);
  const discount = Number(req.body?.discount ?? 0);
  const extraFee = Number(req.body?.extra_fee ?? 0);
  const paymentMethod = String(req.body?.payment_method ?? '').trim();
  const paymentStatus = String(req.body?.payment_status ?? '') as PaymentStatus;
  const paidInput = Number(req.body?.paid_amount ?? 0);
  const orderStatus = (String(req.body?.order_status ?? 'Menunggu antrean') as OrderStatus);
  const notes = String(req.body?.notes ?? '').trim();
  const rawDate = String(req.body?.transaction_date ?? '').trim();

  if (customerName.length < 2) {
    res.status(400).json({ error: 'Nama pelanggan wajib diisi.' });
    return;
  }
  if (!isValidWhatsAppNumber(customerWhatsapp)) {
    res.status(400).json({ error: 'Nomor WhatsApp pelanggan tidak valid (9–15 digit).' });
    return;
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    res.status(400).json({ error: 'Berat atau jumlah cucian harus lebih dari 0.' });
    return;
  }
  if (!PAYMENT_STATUSES.includes(paymentStatus)) {
    res.status(400).json({ error: 'Status pembayaran tidak valid.' });
    return;
  }
  if (!ORDER_STATUSES.includes(orderStatus)) {
    res.status(400).json({ error: 'Status pengerjaan tidak valid.' });
    return;
  }
  if (!paymentMethod) {
    res.status(400).json({ error: 'Metode pembayaran wajib dipilih.' });
    return;
  }

  const rawServiceId = req.body?.service_id;
  const serviceId = rawServiceId ? Number(rawServiceId) : 0;
  const isCustomService = Boolean(req.body?.is_custom_service) || !serviceId;
  const customServiceName = String(req.body?.custom_service_name ?? '').trim();
  const customUnitInput = String(req.body?.custom_unit ?? '').trim();
  const saveToServices = Boolean(req.body?.save_to_services);

  let resolvedService: { id: number | null; name: string; price: number; unit: string };

  if (!isCustomService && serviceId > 0) {
    const service = db
      .prepare('SELECT id, name, price, unit FROM services WHERE id = ?')
      .get(serviceId) as { id: number; name: string; price: number; unit: string } | undefined;

    if (!service) {
      res.status(400).json({ error: 'Jenis layanan yang dipilih tidak ditemukan.' });
      return;
    }
    resolvedService = {
      id: service.id,
      name: service.name,
      price: service.price,
      unit: customUnitInput || service.unit,
    };
  } else {
    if (customServiceName.length < 2 || customServiceName.length > 80) {
      res.status(400).json({ error: 'Nama jenis layanan custom wajib diisi (2–80 karakter).' });
      return;
    }
    if (!customUnitInput || customUnitInput.length > 30) {
      res.status(400).json({ error: 'Satuan layanan custom wajib diisi.' });
      return;
    }
    if (req.body?.unit_price === undefined || !Number.isFinite(Number(req.body.unit_price)) || Number(req.body.unit_price) < 0) {
      res.status(400).json({ error: 'Harga layanan custom tidak valid.' });
      return;
    }
    resolvedService = {
      id: null,
      name: customServiceName,
      price: Math.round(Number(req.body.unit_price)),
      unit: customUnitInput,
    };
  }

  const rawUnitPrice = req.body?.unit_price;
  if (rawUnitPrice !== undefined && (!Number.isFinite(Number(rawUnitPrice)) || Number(rawUnitPrice) < 0)) {
    res.status(400).json({ error: 'Harga per satuan tidak valid.' });
    return;
  }

  const customUnitPrice =
    rawUnitPrice !== undefined
      ? Math.round(Number(rawUnitPrice))
      : resolvedService.price;

  const amounts = calculateOrderAmounts({
    quantity,
    unitPrice: customUnitPrice,
    discount,
    extraFee,
    paymentStatus,
    paidAmount: paidInput,
  });

  if (paymentStatus === 'DP' && (amounts.paidAmount <= 0 || amounts.paidAmount >= amounts.totalAmount)) {
    if (amounts.totalAmount > 0 && amounts.paidAmount <= 0) {
      res.status(400).json({ error: 'Untuk status DP, nominal uang muka harus lebih dari Rp0.' });
      return;
    }
  }

  const now = getJakartaDateTimeString();
  const txDate = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(rawDate)
    ? rawDate.length === 10
      ? `${rawDate} ${now.slice(11)}`
      : rawDate
    : now;
  const txDay = txDate.slice(0, 10);

  const created = db.transaction(() => {
    let resolvedCustomerId: number | null = null;
    if (customerIdRaw && Number(customerIdRaw) > 0) {
      const existingCust = db
        .prepare('SELECT id FROM customers WHERE id = ?')
        .get(Number(customerIdRaw)) as { id: number } | undefined;
      if (existingCust) {
        resolvedCustomerId = existingCust.id;
      }
    }

    if (!resolvedCustomerId) {
      const byPhone = db
        .prepare('SELECT id FROM customers WHERE whatsapp = ?')
        .get(customerWhatsapp) as { id: number } | undefined;
      if (byPhone) {
        resolvedCustomerId = byPhone.id;
      } else {
        const custInfo = db
          .prepare('INSERT INTO customers (name, whatsapp, address, notes, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(customerName, customerWhatsapp, customerAddress, '', now);
        resolvedCustomerId = Number(custInfo.lastInsertRowid);
      }
    }

    let finalServiceId = resolvedService.id;
    if (isCustomService && saveToServices) {
      const svcInfo = db
        .prepare(
          'INSERT INTO services (name, price, unit, estimated_duration, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)'
        )
        .run(resolvedService.name, customUnitPrice, resolvedService.unit, '24 jam', now);
      finalServiceId = Number(svcInfo.lastInsertRowid);
    }

    const invoiceNumber = generateInvoiceNumber(txDay);

    const info = db
      .prepare(`
        INSERT INTO transactions (
          invoice_number, transaction_date, transaction_day, customer_id, customer_name, customer_whatsapp,
          service_id, service_name, quantity, unit, unit_price, subtotal, discount, extra_fee, total_amount,
          payment_method, payment_status, paid_amount, remaining_amount, order_status, notes, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        invoiceNumber,
        txDate,
        txDay,
        resolvedCustomerId,
        customerName,
        customerWhatsapp,
        finalServiceId,
        resolvedService.name,
        quantity,
        resolvedService.unit,
        customUnitPrice,
        amounts.subtotal,
        amounts.discount,
        amounts.extraFee,
        amounts.totalAmount,
        paymentMethod,
        paymentStatus,
        amounts.paidAmount,
        amounts.remainingAmount,
        orderStatus,
        notes,
        req.user?.full_name ?? 'Kasir',
        now,
        now
      );

    return db.prepare('SELECT * FROM transactions WHERE id = ?').get(info.lastInsertRowid);
  })();

  res.status(201).json(created);
});

app.put('/api/transactions/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    return;
  }

  const customerName = String(req.body?.customer_name ?? existing.customer_name).trim();
  const customerWhatsapp = String(req.body?.customer_whatsapp ?? existing.customer_whatsapp).trim();
  const serviceId = Number(req.body?.service_id ?? existing.service_id);
  const quantity = Number(req.body?.quantity ?? existing.quantity);
  const discount = Number(req.body?.discount ?? existing.discount);
  const extraFee = Number(req.body?.extra_fee ?? existing.extra_fee);
  const paymentMethod = String(req.body?.payment_method ?? existing.payment_method).trim();
  const paymentStatus = String(req.body?.payment_status ?? existing.payment_status) as PaymentStatus;
  const paidInput = Number(req.body?.paid_amount ?? existing.paid_amount);
  const orderStatus = String(req.body?.order_status ?? existing.order_status) as OrderStatus;
  const notes = String(req.body?.notes ?? existing.notes).trim();

  if (customerName.length < 2 || !isValidWhatsAppNumber(customerWhatsapp) || !Number.isFinite(quantity) || quantity <= 0) {
    res.status(400).json({ error: 'Data transaksi tidak valid.' });
    return;
  }

  const service = db
    .prepare('SELECT id, name, price, unit FROM services WHERE id = ?')
    .get(serviceId) as { id: number; name: string; price: number; unit: string } | undefined;

  const unitPrice =
    req.body?.unit_price !== undefined
      ? Math.max(0, Math.round(Number(req.body.unit_price)))
      : service?.price ?? Number(existing.unit_price);

  const amounts = calculateOrderAmounts({
    quantity,
    unitPrice,
    discount,
    extraFee,
    paymentStatus,
    paidAmount: paidInput,
  });

  const now = getJakartaDateTimeString();
  db.prepare(`
    UPDATE transactions SET
      customer_name = ?, customer_whatsapp = ?,
      service_id = ?, service_name = ?, quantity = ?, unit = ?, unit_price = ?,
      subtotal = ?, discount = ?, extra_fee = ?, total_amount = ?,
      payment_method = ?, payment_status = ?, paid_amount = ?, remaining_amount = ?,
      order_status = ?, notes = ?, updated_at = ?
    WHERE id = ?
  `).run(
    customerName,
    customerWhatsapp,
    service?.id ?? existing.service_id,
    service?.name ?? existing.service_name,
    quantity,
    service?.unit ?? existing.unit,
    unitPrice,
    amounts.subtotal,
    amounts.discount,
    amounts.extraFee,
    amounts.totalAmount,
    paymentMethod,
    paymentStatus,
    amounts.paidAmount,
    amounts.remainingAmount,
    ORDER_STATUSES.includes(orderStatus) ? orderStatus : String(existing.order_status),
    notes,
    now,
    id
  );

  const updated = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
  res.json(updated);
});

app.patch('/api/transactions/:id/status', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const orderStatus = String(req.body?.order_status ?? '') as OrderStatus;
  if (!ORDER_STATUSES.includes(orderStatus)) {
    res.status(400).json({ error: 'Status pengerjaan tidak valid.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM transactions WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    return;
  }
  const now = getJakartaDateTimeString();
  db.prepare('UPDATE transactions SET order_status = ?, updated_at = ? WHERE id = ?').run(orderStatus, now, id);
  const updated = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
  res.json(updated);
});

app.patch('/api/transactions/:id/payment', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id) as
    | { total_amount: number; payment_method: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    return;
  }

  const paymentStatus = String(req.body?.payment_status ?? 'Lunas') as PaymentStatus;
  const paymentMethod = String(req.body?.payment_method ?? existing.payment_method).trim();
  const paidInput = Number(req.body?.paid_amount ?? existing.total_amount);

  if (!PAYMENT_STATUSES.includes(paymentStatus)) {
    res.status(400).json({ error: 'Status pembayaran tidak valid.' });
    return;
  }

  let paidAmount = 0;
  if (paymentStatus === 'Lunas') {
    paidAmount = existing.total_amount;
  } else if (paymentStatus === 'DP') {
    paidAmount = Math.min(existing.total_amount, Math.max(0, Math.round(paidInput)));
  }
  const remainingAmount = Math.max(0, existing.total_amount - paidAmount);
  const now = getJakartaDateTimeString();

  db.prepare(
    'UPDATE transactions SET payment_status = ?, payment_method = ?, paid_amount = ?, remaining_amount = ?, updated_at = ? WHERE id = ?'
  ).run(paymentStatus, paymentMethod, paidAmount, remainingAmount, now, id);

  const updated = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/transactions/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- EXPENSE CATEGORIES & EXPENSES ROUTES ----------

app.get('/api/expense-categories', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM expense_categories ORDER BY id ASC').all();
  res.json(rows);
});

app.post('/api/expense-categories', requireAuth, (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Nama kategori minimal 2 karakter.' });
    return;
  }
  const dup = db.prepare('SELECT id FROM expense_categories WHERE LOWER(name) = LOWER(?)').get(name);
  if (dup) {
    res.status(409).json({ error: 'Kategori tersebut sudah ada.' });
    return;
  }
  const now = getJakartaDateTimeString();
  const info = db
    .prepare('INSERT INTO expense_categories (name, is_default, created_at) VALUES (?, 0, ?)')
    .run(name, now);
  const created = db.prepare('SELECT * FROM expense_categories WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.put('/api/expense-categories/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name ?? '').trim();
  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Nama kategori minimal 2 karakter.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM expense_categories WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Kategori tidak ditemukan.' });
    return;
  }
  db.transaction(() => {
    db.prepare('UPDATE expense_categories SET name = ? WHERE id = ?').run(name, id);
    db.prepare('UPDATE expenses SET category_name = ? WHERE category_id = ?').run(name, id);
  })();
  const updated = db.prepare('SELECT * FROM expense_categories WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/expense-categories/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM expense_categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.get('/api/expenses', requireAuth, (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (from) {
    clauses.push('expense_date >= ?');
    params.push(from);
  }
  if (to) {
    clauses.push('expense_date <= ?');
    params.push(to);
  }
  if (category) {
    clauses.push('category_name = ?');
    params.push(category);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM expenses ${whereSql} ORDER BY expense_date DESC, id DESC`)
    .all(...params);
  res.json(rows);
});

app.post('/api/expenses', requireAuth, (req: AuthenticatedRequest, res) => {
  const itemName = String(req.body?.item_name ?? '').trim();
  const categoryId = req.body?.category_id ? Number(req.body.category_id) : null;
  let categoryName = String(req.body?.category_name ?? '').trim();
  const quantity = Number(req.body?.quantity);
  const unit = String(req.body?.unit ?? '').trim();
  const unitPrice = Math.round(Number(req.body?.unit_price));
  const expenseDate = String(req.body?.expense_date ?? '').trim() || getJakartaDateString();
  const notes = String(req.body?.notes ?? '').trim();
  const proofImage = String(req.body?.proof_image ?? '').trim();

  if (itemName.length < 2) {
    res.status(400).json({ error: 'Nama barang atau kebutuhan wajib diisi.' });
    return;
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    res.status(400).json({ error: 'Kuantitas harus lebih dari 0.' });
    return;
  }
  if (!unit) {
    res.status(400).json({ error: 'Satuan wajib diisi.' });
    return;
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    res.status(400).json({ error: 'Harga satuan tidak valid.' });
    return;
  }
  if (!isValidImageSource(proofImage)) {
    res.status(400).json({ error: 'Format foto bukti pembayaran tidak valid.' });
    return;
  }

  let resolvedCategoryId: number | null = null;
  if (categoryId) {
    const cat = db
      .prepare('SELECT id, name FROM expense_categories WHERE id = ?')
      .get(categoryId) as { id: number; name: string } | undefined;
    if (cat) {
      resolvedCategoryId = cat.id;
      categoryName = cat.name;
    }
  }
  if (!categoryName) {
    res.status(400).json({ error: 'Kategori pengeluaran wajib dipilih.' });
    return;
  }

  const totalCost = Math.round(quantity * unitPrice);
  const now = getJakartaDateTimeString();

  const info = db
    .prepare(`
      INSERT INTO expenses (
        item_name, category_id, category_name, quantity, unit, unit_price, total_cost,
        expense_date, notes, proof_image, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      itemName,
      resolvedCategoryId,
      categoryName,
      quantity,
      unit,
      unitPrice,
      totalCost,
      expenseDate.slice(0, 10),
      notes,
      proofImage,
      req.user?.full_name ?? 'Admin',
      now
    );

  const created = db.prepare('SELECT * FROM expenses WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.put('/api/expenses/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Data pengeluaran tidak ditemukan.' });
    return;
  }

  const itemName = String(req.body?.item_name ?? existing.item_name).trim();
  const categoryId = req.body?.category_id ? Number(req.body.category_id) : null;
  let categoryName = String(req.body?.category_name ?? existing.category_name).trim();
  const quantity = Number(req.body?.quantity ?? existing.quantity);
  const unit = String(req.body?.unit ?? existing.unit).trim();
  const unitPrice = Math.round(Number(req.body?.unit_price ?? existing.unit_price));
  const expenseDate = String(req.body?.expense_date ?? existing.expense_date).slice(0, 10);
  const notes = String(req.body?.notes ?? existing.notes).trim();
  const proofImage =
    req.body?.proof_image !== undefined ? String(req.body.proof_image).trim() : String(existing.proof_image ?? '');

  if (itemName.length < 2 || !Number.isFinite(quantity) || quantity <= 0 || !unit || unitPrice < 0) {
    res.status(400).json({ error: 'Data pengeluaran tidak valid.' });
    return;
  }
  if (!isValidImageSource(proofImage)) {
    res.status(400).json({ error: 'Format foto bukti pembayaran tidak valid.' });
    return;
  }

  let resolvedCategoryId = existing.category_id as number | null;
  if (categoryId) {
    const cat = db
      .prepare('SELECT id, name FROM expense_categories WHERE id = ?')
      .get(categoryId) as { id: number; name: string } | undefined;
    if (cat) {
      resolvedCategoryId = cat.id;
      categoryName = cat.name;
    }
  }

  const totalCost = Math.round(quantity * unitPrice);

  db.prepare(`
    UPDATE expenses SET
      item_name = ?, category_id = ?, category_name = ?, quantity = ?, unit = ?,
      unit_price = ?, total_cost = ?, expense_date = ?, notes = ?, proof_image = ?
    WHERE id = ?
  `).run(
    itemName,
    resolvedCategoryId,
    categoryName,
    quantity,
    unit,
    unitPrice,
    totalCost,
    expenseDate,
    notes,
    proofImage,
    id
  );

  const updated = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/api/expenses/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- INVENTORY ROUTES ----------

app.get('/api/inventory', requireAuth, (_req, res) => {
  const items = db.prepare('SELECT * FROM inventory_items ORDER BY name ASC').all();
  const logs = db.prepare('SELECT * FROM inventory_logs ORDER BY id DESC LIMIT 100').all();
  res.json({ items, logs });
});

app.post('/api/inventory', requireAuth, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name ?? '').trim();
  const category = String(req.body?.category ?? '').trim();
  const stock = Number(req.body?.stock ?? 0);
  const unit = String(req.body?.unit ?? '').trim();
  const minStock = Number(req.body?.min_stock ?? 0);
  const unitCost = Math.round(Number(req.body?.unit_cost ?? 0));

  if (name.length < 2 || !category || !unit) {
    res.status(400).json({ error: 'Nama barang, kategori, dan satuan wajib diisi.' });
    return;
  }
  if (!Number.isFinite(stock) || stock < 0 || !Number.isFinite(minStock) || minStock < 0 || unitCost < 0) {
    res.status(400).json({ error: 'Stok, batas minimum, dan harga satuan tidak boleh negatif.' });
    return;
  }

  const now = getJakartaDateTimeString();
  const created = db.transaction(() => {
    const info = db
      .prepare(`
        INSERT INTO inventory_items (name, category, stock, unit, min_stock, unit_cost, updated_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(name, category, stock, unit, minStock, unitCost, now, now);

    if (stock > 0) {
      db.prepare(`
        INSERT INTO inventory_logs (item_id, item_name, type, quantity, note, created_by, created_at)
        VALUES (?, ?, 'masuk', ?, 'Stok awal barang baru', ?, ?)
      `).run(info.lastInsertRowid, name, stock, req.user?.full_name ?? 'Admin', now);
    }

    return db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(info.lastInsertRowid);
  })();

  res.status(201).json(created);
});

app.put('/api/inventory/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Barang tidak ditemukan.' });
    return;
  }

  const name = String(req.body?.name ?? existing.name).trim();
  const category = String(req.body?.category ?? existing.category).trim();
  const unit = String(req.body?.unit ?? existing.unit).trim();
  const minStock = Number(req.body?.min_stock ?? existing.min_stock);
  const unitCost = Math.round(Number(req.body?.unit_cost ?? existing.unit_cost));

  if (name.length < 2 || !category || !unit || minStock < 0 || unitCost < 0) {
    res.status(400).json({ error: 'Data barang tidak valid.' });
    return;
  }

  const now = getJakartaDateTimeString();
  db.prepare(
    'UPDATE inventory_items SET name = ?, category = ?, unit = ?, min_stock = ?, unit_cost = ?, updated_at = ? WHERE id = ?'
  ).run(name, category, unit, minStock, unitCost, now, id);

  const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  res.json(updated);
});

app.post('/api/inventory/:id/adjust', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const type = req.body?.type === 'keluar' ? 'keluar' : 'masuk';
  const quantity = Number(req.body?.quantity);
  const note = String(req.body?.note ?? '').trim();

  if (!Number.isFinite(quantity) || quantity <= 0) {
    res.status(400).json({ error: 'Jumlah mutasi stok harus lebih dari 0.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id) as
    | { id: number; name: string; stock: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Barang tidak ditemukan.' });
    return;
  }

  const nextStock = type === 'masuk' ? existing.stock + quantity : existing.stock - quantity;
  if (nextStock < 0) {
    res.status(400).json({ error: `Stok tidak mencukupi. Stok tersedia saat ini: ${existing.stock}.` });
    return;
  }

  const now = getJakartaDateTimeString();
  const updated = db.transaction(() => {
    db.prepare('UPDATE inventory_items SET stock = ?, updated_at = ? WHERE id = ?').run(nextStock, now, id);
    db.prepare(`
      INSERT INTO inventory_logs (item_id, item_name, type, quantity, note, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      existing.name,
      type,
      quantity,
      note || (type === 'masuk' ? 'Penambahan stok' : 'Pemakaian operasional'),
      req.user?.full_name ?? 'Admin',
      now
    );
    return db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  })();

  res.json(updated);
});

app.delete('/api/inventory/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM inventory_items WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- VITE / STATIC FRONTEND ----------

async function startServer() {
  const PORT = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output tidak ditemukan.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LAUNDRY MANAGEMENT SYSTEM server running on http://localhost:${PORT}`);
  });
}

startServer();
