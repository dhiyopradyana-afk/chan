import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {
  getJakartaDateString,
  getJakartaDateTimeString,
  shiftDateString,
} from '../src/utils/laundryLogic.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'laundry.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'kasir')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      shop_name TEXT NOT NULL,
      logo_url TEXT NOT NULL,
      address TEXT NOT NULL,
      whatsapp TEXT NOT NULL,
      receipt_header TEXT NOT NULL,
      receipt_footer TEXT NOT NULL,
      payment_methods_json TEXT NOT NULL,
      units_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price INTEGER NOT NULL CHECK (price >= 0),
      unit TEXT NOT NULL,
      estimated_duration TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      whatsapp TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      transaction_date TEXT NOT NULL,
      transaction_day TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_whatsapp TEXT NOT NULL,
      service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
      service_name TEXT NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit TEXT NOT NULL,
      unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
      subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
      discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
      extra_fee INTEGER NOT NULL DEFAULT 0 CHECK (extra_fee >= 0),
      total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('Lunas', 'Belum Lunas', 'DP')),
      paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
      remaining_amount INTEGER NOT NULL DEFAULT 0 CHECK (remaining_amount >= 0),
      order_status TEXT NOT NULL CHECK (order_status IN (
        'Menunggu antrean',
        'Sedang dicuci',
        'Sedang dikeringkan',
        'Sedang disetrika',
        'Siap diambil',
        'Sudah diambil'
      )),
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'Admin',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expense_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_name TEXT NOT NULL,
      category_id INTEGER REFERENCES expense_categories(id) ON DELETE SET NULL,
      category_name TEXT NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit TEXT NOT NULL,
      unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
      total_cost INTEGER NOT NULL CHECK (total_cost >= 0),
      expense_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      proof_image TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'Admin',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      stock REAL NOT NULL DEFAULT 0 CHECK (stock >= 0),
      unit TEXT NOT NULL,
      min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
      unit_cost INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      item_name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('masuk', 'keluar')),
      quantity REAL NOT NULL CHECK (quantity > 0),
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'Admin',
      created_at TEXT NOT NULL
    );
  `);

  seedInitialData();
}

function seedInitialData(): void {
  const now = getJakartaDateTimeString();
  const today = getJakartaDateString();

  const settingsCount = (db.prepare('SELECT COUNT(*) as count FROM settings').get() as { count: number }).count;
  if (settingsCount === 0) {
    db.prepare(
      `INSERT INTO settings (
        id, shop_name, logo_url, address, whatsapp, receipt_header, receipt_footer,
        payment_methods_json, units_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      1,
      'Elsir Laundry',
      '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
      'Jl. Kemang Raya No. 48, Jakarta Selatan',
      '081280009000',
      'Layanan Laundry Profesional · Cepat, Bersih & Rapi',
      'Terima kasih telah mempercayakan cucian Anda kepada kami. Simpan nota ini sebagai bukti pengambilan.',
      JSON.stringify(['Tunai', 'Transfer', 'QRIS']),
      JSON.stringify(['kg', 'pcs', 'pasang', 'meter', 'liter', 'tabung', 'bulan', 'paket']),
      now
    );
  } else {
    db.prepare(
      `UPDATE settings SET shop_name = ?, updated_at = ? WHERE id = 1 AND shop_name = ?`
    ).run('Elsir Laundry', now, 'LAUNDRY MANAGEMENT SYSTEM');
  }

  const servicesCount = (db.prepare('SELECT COUNT(*) as count FROM services').get() as { count: number }).count;
  if (servicesCount === 0) {
    const insertService = db.prepare(
      `INSERT INTO services (name, price, unit, estimated_duration, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    );
    const initialServices = [
      ['Cuci Kering', 5000, 'kg', '24 jam'],
      ['Cuci Setrika', 7000, 'kg', '48 jam'],
      ['Setrika Saja', 4000, 'kg', '24 jam'],
      ['Cuci Express', 10000, 'kg', '6 jam'],
      ['Laundry Bed Cover', 25000, 'pcs', '72 jam'],
      ['Laundry Sepatu', 20000, 'pasang', '72 jam'],
    ] as const;

    for (const [name, price, unit, est] of initialServices) {
      insertService.run(name, price, unit, est, now);
    }
  }

  const catCount = (db.prepare('SELECT COUNT(*) as count FROM expense_categories').get() as { count: number }).count;
  if (catCount === 0) {
    const insertCat = db.prepare(
      `INSERT INTO expense_categories (name, is_default, created_at) VALUES (?, 1, ?)`
    );
    const initialCategories = [
      'Gas',
      'Sabun deterjen',
      'Parfum laundry',
      'Pewangi',
      'Plastik kemasan',
      'Listrik',
      'Air',
      'Gaji karyawan',
      'Perawatan mesin',
      'Biaya transportasi',
      'Pengeluaran lainnya',
    ];
    for (const cat of initialCategories) {
      insertCat.run(cat, now);
    }
  }

  const custCount = (db.prepare('SELECT COUNT(*) as count FROM customers').get() as { count: number }).count;
  if (custCount === 0) {
    const insertCust = db.prepare(
      `INSERT INTO customers (name, whatsapp, address, notes, created_at) VALUES (?, ?, ?, ?, ?)`
    );
    const c1 = insertCust.run('Rina Kartika', '081298765432', 'Jl. Bangka II No. 14', 'Parfum lavender, lipat rapi', now);
    const c2 = insertCust.run('Hendro Wijaya', '081345678901', 'Apartemen Kemang Village Tower B', 'Kemeja kerja gantung hanger', now);
    const c3 = insertCust.run('Siti Nurhaliza', '085611223344', 'Jl. Pejaten Barat No. 8', 'Alergi pewangi terlalu menyengat', now);

    const services = db.prepare('SELECT id, name, price, unit FROM services ORDER BY id ASC').all() as Array<{
      id: number;
      name: string;
      price: number;
      unit: string;
    }>;

    const yesterday = shiftDateString(today, -1);
    const twoDaysAgo = shiftDateString(today, -2);
    const compactToday = today.replace(/-/g, '');
    const compactYesterday = yesterday.replace(/-/g, '');
    const compactTwoDays = twoDaysAgo.replace(/-/g, '');

    const insertTx = db.prepare(`
      INSERT INTO transactions (
        invoice_number, transaction_date, transaction_day, customer_id, customer_name, customer_whatsapp,
        service_id, service_name, quantity, unit, unit_price, subtotal, discount, extra_fee, total_amount,
        payment_method, payment_status, paid_amount, remaining_amount, order_status, notes, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    if (services.length >= 6) {
      insertTx.run(
        `LDR-${compactToday}-0001`,
        `${today} 09:15:00`,
        today,
        c1.lastInsertRowid,
        'Rina Kartika',
        '081298765432',
        services[1].id,
        services[1].name,
        5,
        services[1].unit,
        services[1].price,
        35000,
        0,
        0,
        35000,
        'QRIS',
        'Lunas',
        35000,
        0,
        'Sedang disetrika',
        'Parfum lavender',
        'Sistem',
        now,
        now
      );

      insertTx.run(
        `LDR-${compactToday}-0002`,
        `${today} 10:40:00`,
        today,
        c2.lastInsertRowid,
        'Hendro Wijaya',
        '081345678901',
        services[3].id,
        services[3].name,
        4,
        services[3].unit,
        services[3].price,
        40000,
        0,
        5000,
        45000,
        'Transfer',
        'DP',
        20000,
        25000,
        'Sedang dicuci',
        'Tambah hanger kemeja',
        'Sistem',
        now,
        now
      );

      insertTx.run(
        `LDR-${compactToday}-0003`,
        `${today} 11:20:00`,
        today,
        c3.lastInsertRowid,
        'Siti Nurhaliza',
        '085611223344',
        services[4].id,
        services[4].name,
        2,
        services[4].unit,
        services[4].price,
        50000,
        5000,
        0,
        45000,
        'Tunai',
        'Belum Lunas',
        0,
        45000,
        'Menunggu antrean',
        'Bayar saat diambil',
        'Sistem',
        now,
        now
      );

      insertTx.run(
        `LDR-${compactYesterday}-0001`,
        `${yesterday} 15:10:00`,
        yesterday,
        c1.lastInsertRowid,
        'Rina Kartika',
        '081298765432',
        services[5].id,
        services[5].name,
        2,
        services[5].unit,
        services[5].price,
        40000,
        0,
        0,
        40000,
        'QRIS',
        'Lunas',
        40000,
        0,
        'Siap diambil',
        'Sepatu kanvas putih',
        'Sistem',
        now,
        now
      );

      insertTx.run(
        `LDR-${compactTwoDays}-0001`,
        `${twoDaysAgo} 13:05:00`,
        twoDaysAgo,
        c2.lastInsertRowid,
        'Hendro Wijaya',
        '081345678901',
        services[0].id,
        services[0].name,
        8,
        services[0].unit,
        services[0].price,
        40000,
        0,
        0,
        40000,
        'Tunai',
        'Lunas',
        40000,
        0,
        'Sudah diambil',
        '',
        'Sistem',
        now,
        now
      );
    }

    const cats = db.prepare('SELECT id, name FROM expense_categories').all() as Array<{ id: number; name: string }>;
    const findCat = (name: string) => cats.find((c) => c.name === name) ?? cats[0];
    const insertExp = db.prepare(`
      INSERT INTO expenses (
        item_name, category_id, category_name, quantity, unit, unit_price, total_cost, expense_date, notes, proof_image, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'Sistem', ?)
    `);

    const gasCat = findCat('Gas');
    const detCat = findCat('Sabun deterjen');
    const parfCat = findCat('Parfum laundry');
    const listCat = findCat('Listrik');

    insertExp.run('Tabung Gas LPG 12 kg', gasCat.id, gasCat.name, 1, 'tabung', 210000, 210000, yesterday, 'Pengisian mesin pengering', now);
    insertExp.run('Deterjen Cair Konsentrat 5L', detCat.id, detCat.name, 2, 'liter', 22000, 44000, today, 'Pembelian harian', now);
    insertExp.run('Parfum Laundry Sakura', parfCat.id, parfCat.name, 3, 'liter', 35000, 105000, twoDaysAgo, 'Stok parfum utama', now);
    insertExp.run('Token Listrik Operasional', listCat.id, listCat.name, 1, 'paket', 250000, 250000, twoDaysAgo, 'Token mesin cuci & setrika uap', now);

    const insertInv = db.prepare(`
      INSERT INTO inventory_items (name, category, stock, unit, min_stock, unit_cost, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertInvLog = db.prepare(`
      INSERT INTO inventory_logs (item_id, item_name, type, quantity, note, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, 'Sistem', ?)
    `);

    const invSeeds = [
      ['Gas LPG 12 kg', 'Gas', 2, 'tabung', 2, 210000],
      ['Deterjen Cair Konsentrat', 'Sabun deterjen', 18, 'liter', 5, 22000],
      ['Parfum Laundry Sakura', 'Parfum laundry', 4, 'liter', 5, 35000],
      ['Pewangi Pelembut Linen', 'Pewangi', 12, 'liter', 4, 18000],
      ['Plastik Kemasan Roll', 'Plastik kemasan', 15, 'pcs', 5, 25000],
    ] as const;

    for (const [name, category, stock, unit, minStock, unitCost] of invSeeds) {
      const res = insertInv.run(name, category, stock, unit, minStock, unitCost, now, now);
      insertInvLog.run(res.lastInsertRowid, name, 'masuk', stock, 'Stok awal operasional', now);
    }
  }
}

export function generateInvoiceNumber(dayStr: string): string {
  const compact = dayStr.replace(/-/g, '');
  const prefix = `LDR-${compact}-`;
  const row = db
    .prepare('SELECT invoice_number FROM transactions WHERE invoice_number LIKE ? ORDER BY id DESC LIMIT 1')
    .get(`${prefix}%`) as { invoice_number: string } | undefined;

  let seq = 1;
  if (row?.invoice_number) {
    const parts = row.invoice_number.split('-');
    const lastNum = Number(parts[parts.length - 1]);
    if (Number.isFinite(lastNum) && lastNum >= 1) {
      seq = lastNum + 1;
    }
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}
