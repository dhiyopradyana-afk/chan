import { asc, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  customers,
  notifications,
  services,
  settings,
  transactions,
} from '../db/schema.ts';
import type { PublicUser } from '../db/users.ts';
import { AppError, isValidImageSource } from '../utils/apiResponse.ts';
import { isValidWhatsAppNumber } from '../utils/laundryLogic.ts';
import { recordAuditLog } from './auditService.ts';
import { serializeTransaction } from './transactionService.ts';

// ---------- CUSTOMERS ----------

export async function listCustomers(search?: string) {
  try {
    const q = (search || '').trim();
    const custRows = await db
      .select()
      .from(customers)
      .where(
        q
          ? or(
              ilike(customers.name, `%${q}%`),
              ilike(customers.phone, `%${q}%`),
              ilike(customers.address, `%${q}%`)
            )
          : undefined
      )
      .orderBy(desc(customers.id));

    const allTx = await db.select().from(transactions);
    const statsByCustomer = new Map<
      number,
      { count: number; totalAmount: number; totalPaid: number; totalUnpaid: number }
    >();

    for (const tx of allTx) {
      if (!tx.customerId) continue;
      const cur = statsByCustomer.get(tx.customerId) ?? {
        count: 0,
        totalAmount: 0,
        totalPaid: 0,
        totalUnpaid: 0,
      };
      cur.count += 1;
      cur.totalAmount += Math.max(0, tx.grandTotal);
      cur.totalPaid += Math.max(0, tx.paidAmount);
      cur.totalUnpaid += Math.max(0, tx.remainingAmount);
      statsByCustomer.set(tx.customerId, cur);
    }

    return custRows.map((c) => {
      const st = statsByCustomer.get(c.id) ?? {
        count: 0,
        totalAmount: 0,
        totalPaid: 0,
        totalUnpaid: 0,
      };
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        whatsapp: c.phone,
        address: c.address,
        notes: c.notes,
        created_at: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
        updated_at: c.updatedAt instanceof Date ? c.updatedAt.toISOString() : String(c.updatedAt),
        total_transactions: st.count,
        total_transaction_value: st.totalAmount,
        total_spend: st.totalPaid,
        total_paid: st.totalPaid,
        total_unpaid: st.totalUnpaid,
        total_piutang: st.totalUnpaid,
      };
    });
  } catch (error) {
    console.error('listCustomers failed:', error);
    throw new Error('Gagal memuat daftar pelanggan.', { cause: error });
  }
}

export async function getCustomerById(id: number) {
  try {
    const rows = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (rows.length === 0) {
      throw new AppError('Pelanggan tidak ditemukan.', 404);
    }
    const txRows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.customerId, id))
      .orderBy(desc(transactions.transactionDate), desc(transactions.id));

    const totalPaid = txRows.reduce((s, t) => s + Math.max(0, t.paidAmount), 0);
    const totalUnpaid = txRows.reduce((s, t) => s + Math.max(0, t.remainingAmount), 0);
    const totalAmount = txRows.reduce((s, t) => s + Math.max(0, t.grandTotal), 0);

    const c = rows[0];
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      whatsapp: c.phone,
      address: c.address,
      notes: c.notes,
      created_at: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
      total_transactions: txRows.length,
      total_transaction_value: totalAmount,
      total_spend: totalPaid,
      total_paid: totalPaid,
      total_unpaid: totalUnpaid,
      total_piutang: totalUnpaid,
      transactions: txRows.map((t) => serializeTransaction(t)),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getCustomerById failed:', error);
    throw new Error('Gagal memuat profil pelanggan.', { cause: error });
  }
}

export async function getCustomerTransactions(customerId: number) {
  try {
    const rows = await db
      .select()
      .from(transactions)
      .where(eq(transactions.customerId, customerId))
      .orderBy(desc(transactions.transactionDate), desc(transactions.id));
    return rows.map((t) => serializeTransaction(t));
  } catch (error) {
    console.error('getCustomerTransactions failed:', error);
    throw new Error('Gagal memuat riwayat transaksi pelanggan.', { cause: error });
  }
}

export async function createCustomer(
  payload: { name: string; phone?: string; whatsapp?: string; address?: string; notes?: string },
  user: PublicUser
) {
  const phone = (payload.phone ?? payload.whatsapp ?? '').trim();
  if (payload.name.trim().length < 2) {
    throw new AppError('Nama pelanggan minimal 2 karakter.', 400);
  }
  if (!isValidWhatsAppNumber(phone)) {
    throw new AppError('Nomor WhatsApp tidak valid (9-15 digit).', 400);
  }
  try {
    const inserted = await db
      .insert(customers)
      .values({
        name: payload.name.trim(),
        phone,
        address: (payload.address || '').trim(),
        notes: (payload.notes || '').trim(),
      })
      .returning();

    await recordAuditLog(db, {
      userId: user.id,
      userName: user.name,
      action: 'CREATE_CUSTOMER',
      entityType: 'customer',
      entityId: inserted[0].id,
      details: `${inserted[0].name} (${phone})`,
    });

    const c = inserted[0];
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      whatsapp: c.phone,
      address: c.address,
      notes: c.notes,
      created_at: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
    };
  } catch (error) {
    console.error('createCustomer failed:', error);
    throw new Error('Gagal menambahkan pelanggan.', { cause: error });
  }
}

export async function updateCustomer(
  id: number,
  payload: { name: string; phone?: string; whatsapp?: string; address?: string; notes?: string },
  user: PublicUser
) {
  const phone = (payload.phone ?? payload.whatsapp ?? '').trim();
  if (payload.name.trim().length < 2 || !isValidWhatsAppNumber(phone)) {
    throw new AppError('Nama dan nomor WhatsApp pelanggan wajib valid.', 400);
  }
  try {
    const existing = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Pelanggan tidak ditemukan.', 404);
    }
    const updated = await db
      .update(customers)
      .set({
        name: payload.name.trim(),
        phone,
        address: (payload.address || '').trim(),
        notes: (payload.notes || '').trim(),
        updatedAt: new Date(),
      })
      .where(eq(customers.id, id))
      .returning();

    await recordAuditLog(db, {
      userId: user.id,
      userName: user.name,
      action: 'UPDATE_CUSTOMER',
      entityType: 'customer',
      entityId: id,
      details: `Memperbarui pelanggan ${updated[0].name}`,
    });

    const c = updated[0];
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      whatsapp: c.phone,
      address: c.address,
      notes: c.notes,
      created_at: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateCustomer failed:', error);
    throw new Error('Gagal memperbarui pelanggan.', { cause: error });
  }
}

export async function deleteCustomer(id: number, user: PublicUser) {
  try {
    const existing = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Pelanggan tidak ditemukan.', 404);
    }
    await db.delete(customers).where(eq(customers.id, id));
    await recordAuditLog(db, {
      userId: user.id,
      userName: user.name,
      action: 'DELETE_CUSTOMER',
      entityType: 'customer',
      entityId: id,
      details: `Menghapus pelanggan "${existing[0].name}"`,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteCustomer failed:', error);
    throw new Error('Gagal menghapus pelanggan.', { cause: error });
  }
}

// ---------- SERVICES ----------

export function serializeService(row: typeof services.$inferSelect) {
  return {
    id: row.id,
    name: row.serviceName,
    service_name: row.serviceName,
    description: row.description,
    price: row.price,
    unit: row.unit,
    estimated_duration: row.estimatedDuration,
    is_active: row.isActive ? 1 : 0,
    active: row.isActive,
    created_at: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updated_at: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export async function listServices() {
  try {
    const rows = await db.select().from(services).orderBy(asc(services.id));
    return rows.map(serializeService);
  } catch (error) {
    console.error('listServices failed:', error);
    throw new Error('Gagal memuat daftar layanan.', { cause: error });
  }
}

export async function createService(
  payload: {
    name?: string;
    service_name?: string;
    description?: string;
    price: number;
    unit: string;
    estimated_duration: string;
    is_active?: boolean | number;
  },
  user: PublicUser
) {
  const serviceName = (payload.service_name || payload.name || '').trim();
  if (serviceName.length < 2) {
    throw new AppError('Nama layanan minimal 2 karakter.', 400);
  }
  const active = payload.is_active === false || payload.is_active === 0 ? false : true;
  try {
    const inserted = await db
      .insert(services)
      .values({
        serviceName,
        description: (payload.description || '').trim(),
        price: Math.max(0, Math.round(payload.price)),
        unit: payload.unit.trim(),
        estimatedDuration: payload.estimated_duration.trim(),
        isActive: active,
      })
      .returning();

    await recordAuditLog(db, {
      userId: user.id,
      userName: user.name,
      action: 'CREATE_SERVICE',
      entityType: 'service',
      entityId: inserted[0].id,
      details: `${serviceName} · Rp${inserted[0].price}/${inserted[0].unit}`,
    });

    return serializeService(inserted[0]);
  } catch (error) {
    console.error('createService failed:', error);
    throw new Error('Gagal menambahkan layanan.', { cause: error });
  }
}

export async function updateService(
  id: number,
  payload: {
    name?: string;
    service_name?: string;
    description?: string;
    price: number;
    unit: string;
    estimated_duration: string;
    is_active?: boolean | number;
  },
  user: PublicUser
) {
  const serviceName = (payload.service_name || payload.name || '').trim();
  if (serviceName.length < 2) {
    throw new AppError('Nama layanan minimal 2 karakter.', 400);
  }
  const active = payload.is_active === false || payload.is_active === 0 ? false : true;
  try {
    const existing = await db.select().from(services).where(eq(services.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Layanan tidak ditemukan.', 404);
    }
    const updated = await db
      .update(services)
      .set({
        serviceName,
        description: payload.description ?? existing[0].description,
        price: Math.max(0, Math.round(payload.price)),
        unit: payload.unit.trim(),
        estimatedDuration: payload.estimated_duration.trim(),
        isActive: active,
        updatedAt: new Date(),
      })
      .where(eq(services.id, id))
      .returning();

    await recordAuditLog(db, {
      userId: user.id,
      userName: user.name,
      action: 'UPDATE_SERVICE',
      entityType: 'service',
      entityId: id,
      details: `${serviceName} diperbarui menjadi Rp${updated[0].price}/${updated[0].unit}`,
    });

    return serializeService(updated[0]);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateService failed:', error);
    throw new Error('Gagal memperbarui layanan.', { cause: error });
  }
}

export async function deleteService(id: number, user: PublicUser) {
  try {
    const existing = await db.select().from(services).where(eq(services.id, id)).limit(1);
    if (existing.length === 0) {
      throw new AppError('Layanan tidak ditemukan.', 404);
    }
    await db.delete(services).where(eq(services.id, id));
    await recordAuditLog(db, {
      userId: user.id,
      userName: user.name,
      action: 'DELETE_SERVICE',
      entityType: 'service',
      entityId: id,
      details: `Menghapus layanan "${existing[0].serviceName}"`,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteService failed:', error);
    throw new Error('Gagal menghapus layanan.', { cause: error });
  }
}

// ---------- SETTINGS ----------

export function serializeSettings(row: typeof settings.$inferSelect) {
  let paymentMethods = ['Tunai', 'Transfer', 'QRIS'];
  let units = ['kg', 'pcs', 'pasang', 'meter'];
  try {
    paymentMethods = JSON.parse(row.paymentMethodsJson);
  } catch {
    // keep default
  }
  try {
    units = JSON.parse(row.unitsJson);
  } catch {
    // keep default
  }

  return {
    id: row.id,
    shop_name: row.businessName,
    business_name: row.businessName,
    logo_url: row.businessLogo,
    business_logo: row.businessLogo,
    address: row.businessAddress,
    business_address: row.businessAddress,
    whatsapp: row.businessPhone,
    business_phone: row.businessPhone,
    currency: row.currency,
    timezone: row.timezone,
    receipt_header: row.receiptHeader,
    receipt_footer: row.receiptFooter,
    payment_methods: paymentMethods,
    units,
    updated_at: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export async function getSettings() {
  try {
    const rows = await db.select().from(settings).orderBy(asc(settings.id)).limit(1);
    if (rows.length === 0) {
      return null;
    }
    return serializeSettings(rows[0]);
  } catch (error) {
    console.error('getSettings failed:', error);
    throw new Error('Gagal memuat pengaturan usaha.', { cause: error });
  }
}

export async function updateSettings(
  payload: Record<string, unknown>,
  user: PublicUser
) {
  try {
    const rows = await db.select().from(settings).orderBy(asc(settings.id)).limit(1);
    if (rows.length === 0) {
      throw new AppError('Pengaturan belum diinisialisasi.', 404);
    }
    const existing = rows[0];

    const businessName = String(
      payload.business_name ?? payload.shop_name ?? existing.businessName
    ).trim();
    const businessLogo = String(
      payload.business_logo ?? payload.logo_url ?? existing.businessLogo
    ).trim();
    const businessAddress = String(
      payload.business_address ?? payload.address ?? existing.businessAddress
    ).trim();
    const businessPhone = String(
      payload.business_phone ?? payload.whatsapp ?? existing.businessPhone
    ).trim();
    const receiptHeader = String(payload.receipt_header ?? existing.receiptHeader).trim();
    const receiptFooter = String(payload.receipt_footer ?? existing.receiptFooter).trim();
    const currency = String(payload.currency ?? existing.currency).trim() || 'IDR';
    const timezone = String(payload.timezone ?? existing.timezone).trim() || 'Asia/Jakarta';

    if (businessName.length < 2) {
      throw new AppError('Nama usaha laundry minimal 2 karakter.', 400);
    }
    if (!isValidImageSource(businessLogo)) {
      throw new AppError('Format logo tidak valid (gunakan PNG/JPG/WEBP).', 400);
    }
    if (businessPhone && !isValidWhatsAppNumber(businessPhone)) {
      throw new AppError('Nomor WhatsApp usaha tidak valid (9-15 digit).', 400);
    }

    const paymentMethodsJson = Array.isArray(payload.payment_methods)
      ? JSON.stringify(payload.payment_methods.map((m) => String(m).trim()).filter(Boolean))
      : existing.paymentMethodsJson;
    const unitsJson = Array.isArray(payload.units)
      ? JSON.stringify(payload.units.map((u) => String(u).trim()).filter(Boolean))
      : existing.unitsJson;

    const updated = await db
      .update(settings)
      .set({
        businessName,
        businessLogo:
          businessLogo || '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
        businessAddress,
        businessPhone,
        currency,
        timezone,
        receiptHeader,
        receiptFooter,
        paymentMethodsJson,
        unitsJson,
        updatedAt: new Date(),
      })
      .where(eq(settings.id, existing.id))
      .returning();

    await recordAuditLog(db, {
      userId: user.id,
      userName: user.name,
      action: 'UPDATE_SETTINGS',
      entityType: 'settings',
      entityId: existing.id,
      details: `Pengaturan usaha "${businessName}" diperbarui oleh ${user.name}`,
    });

    return serializeSettings(updated[0]);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateSettings failed:', error);
    throw new Error('Gagal menyimpan pengaturan usaha.', { cause: error });
  }
}

// ---------- NOTIFICATIONS ----------

export async function listNotifications(onlyUnread = false) {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(onlyUnread ? eq(notifications.isRead, false) : undefined)
      .orderBy(desc(notifications.id))
      .limit(50);

    return rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      message: n.message,
      reference_type: n.referenceType,
      reference_id: n.referenceId,
      is_read: n.isRead,
      created_at: n.createdAt instanceof Date ? n.createdAt.toISOString() : String(n.createdAt),
    }));
  } catch (error) {
    console.error('listNotifications failed:', error);
    throw new Error('Gagal memuat notifikasi.', { cause: error });
  }
}

export async function markNotificationRead(id: number) {
  try {
    const updated = await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id))
      .returning();
    if (updated.length === 0) {
      throw new AppError('Notifikasi tidak ditemukan.', 404);
    }
    return updated[0];
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('markNotificationRead failed:', error);
    throw new Error('Gagal menandai notifikasi.', { cause: error });
  }
}

export async function markAllNotificationsRead() {
  try {
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.isRead, false));
    return { marked: true };
  } catch (error) {
    console.error('markAllNotificationsRead failed:', error);
    throw new Error('Gagal menandai semua notifikasi.', { cause: error });
  }
}
