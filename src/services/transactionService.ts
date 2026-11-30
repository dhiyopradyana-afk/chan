import { and, desc, eq, gte, ilike, lte, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  customers,
  payments,
  services,
  transactionDetails,
  transactions,
} from '../db/schema.ts';
import type { PublicUser } from '../db/users.ts';
import {
  AppError,
  computePaymentStatusFromAmounts,
  toCanonicalPaymentStatus,
  toUiPaymentStatus,
} from '../utils/apiResponse.ts';
import {
  getJakartaDateString,
  getJakartaDateTimeString,
  isValidWhatsAppNumber,
} from '../utils/laundryLogic.ts';
import { createNotification, recordAuditLog } from './auditService.ts';

export function serializeTransaction(
  row: typeof transactions.$inferSelect,
  details?: Array<typeof transactionDetails.$inferSelect>,
  paymentRows?: Array<typeof payments.$inferSelect>
) {
  return {
    id: row.id,
    invoice_number: row.invoiceNumber,
    transaction_date: row.transactionDate,
    transaction_day: row.transactionDay,
    customer_id: row.customerId,
    user_id: row.userId,
    customer_name: row.customerNameSnapshot,
    customer_whatsapp: row.customerPhoneSnapshot,
    service_id: row.serviceId,
    service_name: row.serviceNameSummary,
    quantity: row.quantity,
    unit: row.unit,
    unit_price: row.unitPrice,
    subtotal: row.subtotal,
    discount: row.discount,
    extra_fee: row.additionalFee,
    additional_fee: row.additionalFee,
    total_amount: row.grandTotal,
    grand_total: row.grandTotal,
    payment_method: row.paymentMethod,
    payment_status: toUiPaymentStatus(row.paymentStatus),
    payment_status_code: toCanonicalPaymentStatus(row.paymentStatus),
    paid_amount: row.paidAmount,
    remaining_amount: row.remainingAmount,
    order_status: row.orderStatus,
    notes: row.notes,
    created_by: row.createdByName,
    created_at: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updated_at: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
    ...(details
      ? {
          details: details.map((d) => ({
            id: d.id,
            transaction_id: d.transactionId,
            service_id: d.serviceId,
            service_name_snapshot: d.serviceNameSnapshot,
            quantity: d.quantity,
            unit: d.unit,
            unit_price: d.unitPrice,
            subtotal: d.subtotal,
          })),
        }
      : {}),
    ...(paymentRows
      ? {
          payments: paymentRows.map((p) => ({
            id: p.id,
            transaction_id: p.transactionId,
            amount: p.amount,
            payment_method: p.paymentMethod,
            payment_date: p.paymentDate,
            reference_number: p.referenceNumber,
            notes: p.notes,
            created_at:
              p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt),
          })),
        }
      : {}),
  };
}

export async function generateNextInvoiceNumber(
  txDay: string,
  executor: Pick<typeof db, 'select'> = db
): Promise<string> {
  const cleanDay = txDay.slice(0, 10).replace(/-/g, '');
  const prefix = `LDR-${cleanDay}-`;
  const existing = await executor
    .select({ invoiceNumber: transactions.invoiceNumber })
    .from(transactions)
    .where(ilike(transactions.invoiceNumber, `${prefix}%`))
    .orderBy(desc(transactions.invoiceNumber))
    .limit(20);

  let maxSeq = 0;
  for (const row of existing) {
    const suffix = row.invoiceNumber.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export async function listTransactions(filters: {
  from?: string;
  to?: string;
  orderStatus?: string;
  paymentStatus?: string;
  search?: string;
}) {
  try {
    const conditions = [];
    if (filters.from) {
      conditions.push(gte(transactions.transactionDay, filters.from.slice(0, 10)));
    }
    if (filters.to) {
      conditions.push(lte(transactions.transactionDay, filters.to.slice(0, 10)));
    }
    if (filters.orderStatus) {
      conditions.push(eq(transactions.orderStatus, filters.orderStatus));
    }
    if (filters.paymentStatus) {
      conditions.push(eq(transactions.paymentStatus, toCanonicalPaymentStatus(filters.paymentStatus)));
    }
    if (filters.search) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(transactions.invoiceNumber, pattern),
          ilike(transactions.customerNameSnapshot, pattern),
          ilike(transactions.customerPhoneSnapshot, pattern),
          ilike(transactions.serviceNameSummary, pattern)
        )
      );
    }

    const rows = await db
      .select()
      .from(transactions)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(transactions.transactionDate), desc(transactions.id));

    return rows.map((r) => serializeTransaction(r));
  } catch (error) {
    console.error('listTransactions failed:', error);
    throw new Error('Gagal memuat daftar transaksi.', { cause: error });
  }
}

export async function getTransactionById(id: number) {
  try {
    const rows = await db.select().from(transactions).where(eq(transactions.id, id)).limit(1);
    if (rows.length === 0) {
      throw new AppError('Transaksi tidak ditemukan.', 404);
    }
    const detailRows = await db
      .select()
      .from(transactionDetails)
      .where(eq(transactionDetails.transactionId, id));
    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.transactionId, id))
      .orderBy(desc(payments.id));

    return serializeTransaction(rows[0], detailRows, paymentRows);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getTransactionById failed:', error);
    throw new Error('Gagal memuat detail transaksi.', { cause: error });
  }
}

interface ResolvedLineItem {
  serviceId: number | null;
  serviceNameSnapshot: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  saveToServices: boolean;
}

export async function createTransaction(
  payload: {
    transaction_date?: string;
    customer_id?: number | null;
    customer_name?: string;
    customer_whatsapp?: string;
    customer_phone?: string;
    customer_address?: string;
    is_custom_service?: boolean;
    service_id?: number | null;
    custom_service_name?: string;
    custom_unit?: string;
    save_to_services?: boolean;
    quantity?: number;
    unit_price?: number;
    details?: Array<{
      service_id?: number | null;
      custom_service_name?: string;
      custom_unit?: string;
      quantity: number;
      unit_price?: number;
      save_to_services?: boolean;
    }>;
    items?: Array<{
      service_id?: number | null;
      custom_service_name?: string;
      custom_unit?: string;
      quantity: number;
      unit_price?: number;
      save_to_services?: boolean;
    }>;
    discount?: number;
    extra_fee?: number;
    additional_fee?: number;
    payment_method: string;
    payment_status?: string;
    paid_amount?: number;
    reference_number?: string;
    order_status?: string;
    notes?: string;
  },
  user: PublicUser
) {
  const now = getJakartaDateTimeString();
  const rawDate = (payload.transaction_date || '').trim();
  const txDate = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(rawDate)
    ? rawDate.length === 10
      ? `${rawDate} ${now.slice(11)}`
      : rawDate
    : now;
  const txDay = txDate.slice(0, 10);

  const lineInputs =
    payload.details && payload.details.length > 0
      ? payload.details
      : payload.items && payload.items.length > 0
      ? payload.items
      : null;

  const rawItems = lineInputs
    ? lineInputs
    : [
          {
            service_id: payload.is_custom_service ? null : payload.service_id ?? null,
            custom_service_name: payload.custom_service_name,
            custom_unit: payload.custom_unit,
            quantity: payload.quantity ?? 0,
            unit_price: payload.unit_price,
            save_to_services: payload.save_to_services ?? false,
          },
        ];

  if (rawItems.length === 0 || rawItems.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) {
    throw new AppError('Detail layanan dan kuantitas wajib lebih dari 0.', 400);
  }

  try {
    return await db.transaction(async (tx) => {
      // 1. Resolve or create customer
      let resolvedCustomerId: number | null = null;
      let resolvedCustomerName = (payload.customer_name || '').trim();
      let resolvedCustomerPhone = (payload.customer_whatsapp || payload.customer_phone || '').trim();

      if (payload.customer_id) {
        const custRows = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, payload.customer_id))
          .limit(1);
        if (custRows.length === 0) {
          throw new AppError('Pelanggan yang dipilih tidak ditemukan.', 400);
        }
        resolvedCustomerId = custRows[0].id;
        if (!resolvedCustomerName) resolvedCustomerName = custRows[0].name;
        if (!resolvedCustomerPhone) resolvedCustomerPhone = custRows[0].phone;
      } else {
        if (resolvedCustomerName.length < 2) {
          throw new AppError('Nama pelanggan wajib diisi minimal 2 karakter.', 400);
        }
        if (!isValidWhatsAppNumber(resolvedCustomerPhone)) {
          throw new AppError('Nomor WhatsApp pelanggan tidak valid (9-15 digit).', 400);
        }
        const byPhone = await tx
          .select()
          .from(customers)
          .where(eq(customers.phone, resolvedCustomerPhone))
          .limit(1);
        if (byPhone.length > 0) {
          resolvedCustomerId = byPhone[0].id;
        } else {
          const insertedCust = await tx
            .insert(customers)
            .values({
              name: resolvedCustomerName,
              phone: resolvedCustomerPhone,
              address: (payload.customer_address || '').trim(),
              notes: '',
            })
            .returning();
          resolvedCustomerId = insertedCust[0].id;
        }
      }

      // 2. Resolve each service line item authoritatively from DB
      const resolvedItems: ResolvedLineItem[] = [];
      for (const item of rawItems) {
        if (item.service_id) {
          const svcRows = await tx
            .select()
            .from(services)
            .where(eq(services.id, item.service_id))
            .limit(1);
          if (svcRows.length === 0) {
            throw new AppError('Jenis layanan yang dipilih tidak ditemukan.', 400);
          }
          const svc = svcRows[0];
          const unitPrice = svc.price;
          const subtotal = Math.round(item.quantity * unitPrice);
          resolvedItems.push({
            serviceId: svc.id,
            serviceNameSnapshot: svc.serviceName,
            quantity: item.quantity,
            unit: item.custom_unit?.trim() || svc.unit,
            unitPrice,
            subtotal,
            saveToServices: false,
          });
        } else {
          const customName = (item.custom_service_name || '').trim();
          const customUnit = (item.custom_unit || 'kg').trim();
          const customPrice = Math.round(Number(item.unit_price ?? -1));
          if (customName.length < 2) {
            throw new AppError('Nama jenis layanan custom minimal 2 karakter.', 400);
          }
          if (!Number.isFinite(customPrice) || customPrice < 0) {
            throw new AppError('Harga layanan custom tidak valid.', 400);
          }

          let newSvcId: number | null = null;
          if (item.save_to_services) {
            const createdSvc = await tx
              .insert(services)
              .values({
                serviceName: customName,
                price: customPrice,
                unit: customUnit,
                estimatedDuration: '24 jam',
                isActive: true,
              })
              .returning();
            newSvcId = createdSvc[0].id;
          }

          resolvedItems.push({
            serviceId: newSvcId,
            serviceNameSnapshot: customName,
            quantity: item.quantity,
            unit: customUnit,
            unitPrice: customPrice,
            subtotal: Math.round(item.quantity * customPrice),
            saveToServices: Boolean(item.save_to_services),
          });
        }
      }

      // 3. Server-side authoritative calculation
      const subtotal = resolvedItems.reduce((sum, i) => sum + i.subtotal, 0);
      const discount = Math.max(0, Math.round(Number(payload.discount) || 0));
      const additionalFee = Math.max(
        0,
        Math.round(Number(payload.additional_fee ?? payload.extra_fee) || 0)
      );
      const grandTotal = Math.max(0, subtotal - discount + additionalFee);

      const requestedStatus = toCanonicalPaymentStatus(payload.payment_status);
      let paidAmount = 0;
      if (requestedStatus === 'PAID') {
        paidAmount = grandTotal;
      } else if (requestedStatus === 'PARTIAL') {
        paidAmount = Math.min(grandTotal, Math.max(0, Math.round(Number(payload.paid_amount) || 0)));
        if (grandTotal > 0 && paidAmount <= 0) {
          throw new AppError('Nominal uang muka (DP) harus lebih dari Rp0.', 400);
        }
      } else {
        paidAmount = 0;
      }

      const finalPaymentStatus = computePaymentStatusFromAmounts(grandTotal, paidAmount);
      const remainingAmount = Math.max(0, grandTotal - paidAmount);

      const invoiceNumber = await generateNextInvoiceNumber(txDay, tx);
      const primaryItem = resolvedItems[0];
      const serviceSummary =
        resolvedItems.length === 1
          ? primaryItem.serviceNameSnapshot
          : `${primaryItem.serviceNameSnapshot} (+${resolvedItems.length - 1} layanan)`;
      const totalQty =
        resolvedItems.length === 1
          ? primaryItem.quantity
          : Number(resolvedItems.reduce((s, i) => s + i.quantity, 0).toFixed(3));

      const insertedTx = await tx
        .insert(transactions)
        .values({
          invoiceNumber,
          customerId: resolvedCustomerId,
          userId: user.id,
          customerNameSnapshot: resolvedCustomerName,
          customerPhoneSnapshot: resolvedCustomerPhone,
          serviceId: primaryItem.serviceId,
          serviceNameSummary: serviceSummary,
          quantity: totalQty,
          unit: primaryItem.unit,
          unitPrice: primaryItem.unitPrice,
          transactionDate: txDate,
          transactionDay: txDay,
          subtotal,
          discount,
          additionalFee,
          grandTotal,
          paidAmount,
          remainingAmount,
          paymentStatus: finalPaymentStatus,
          paymentMethod: payload.payment_method.trim(),
          orderStatus: payload.order_status || 'Menunggu antrean',
          notes: (payload.notes || '').trim(),
          createdByName: user.name,
        })
        .returning();

      const createdTx = insertedTx[0];

      const insertedDetails = await tx
        .insert(transactionDetails)
        .values(
          resolvedItems.map((item) => ({
            transactionId: createdTx.id,
            serviceId: item.serviceId,
            serviceNameSnapshot: item.serviceNameSnapshot,
            quantity: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            subtotal: item.subtotal,
          }))
        )
        .returning();

      let insertedPayments: Array<typeof payments.$inferSelect> = [];
      if (paidAmount > 0) {
        insertedPayments = await tx
          .insert(payments)
          .values({
            transactionId: createdTx.id,
            amount: paidAmount,
            paymentMethod: payload.payment_method.trim(),
            paymentDate: txDate,
            referenceNumber: (payload.reference_number || '').trim(),
            notes: finalPaymentStatus === 'PAID' ? 'Pembayaran lunas saat transaksi' : 'Pembayaran DP awal',
            userId: user.id,
          })
          .returning();

        await createNotification(tx, {
          type: 'PAYMENT_RECORDED',
          title: `Pembayaran ${invoiceNumber}`,
          message: `Pembayaran sebesar Rp${paidAmount.toLocaleString('id-ID')} dicatat (${payload.payment_method.trim()}).`,
          referenceType: 'transaction',
          referenceId: createdTx.id,
        });
      }

      if (remainingAmount > 0) {
        await createNotification(tx, {
          type: 'UNPAID_ORDER',
          title: `Tagihan Belum Lunas (${invoiceNumber})`,
          message: `${resolvedCustomerName} memiliki sisa tagihan Rp${remainingAmount.toLocaleString('id-ID')}.`,
          referenceType: 'transaction',
          referenceId: createdTx.id,
        });
      }

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'CREATE_TRANSACTION',
        entityType: 'transaction',
        entityId: createdTx.id,
        details: `${invoiceNumber} · ${resolvedCustomerName} · Total Rp${grandTotal} · Status ${finalPaymentStatus}`,
      });

      return serializeTransaction(createdTx, insertedDetails, insertedPayments);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createTransaction failed:', error);
    throw new Error('Gagal menyimpan transaksi laundry.', { cause: error });
  }
}

export async function updateTransaction(
  id: number,
  payload: Record<string, unknown>,
  user: PublicUser
) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);
      if (existingRows.length === 0) {
        throw new AppError('Transaksi tidak ditemukan.', 404);
      }
      const existing = existingRows[0];

      const customerName = String(payload.customer_name ?? existing.customerNameSnapshot).trim();
      const customerWhatsapp = String(
        payload.customer_whatsapp ?? existing.customerPhoneSnapshot
      ).trim();
      if (customerName.length < 2 || !isValidWhatsAppNumber(customerWhatsapp)) {
        throw new AppError('Nama dan nomor WhatsApp pelanggan harus valid.', 400);
      }

      const quantity = Number(payload.quantity ?? existing.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new AppError('Kuantitas harus lebih dari 0.', 400);
      }

      let serviceId = existing.serviceId;
      let serviceName = existing.serviceNameSummary;
      let unit = existing.unit;
      let unitPrice = existing.unitPrice;

      if (payload.service_id) {
        const svcRows = await tx
          .select()
          .from(services)
          .where(eq(services.id, Number(payload.service_id)))
          .limit(1);
        if (svcRows.length > 0) {
          serviceId = svcRows[0].id;
          serviceName = svcRows[0].serviceName;
          unit = svcRows[0].unit;
          unitPrice = svcRows[0].price;
        }
      }
      if (payload.unit_price !== undefined) {
        unitPrice = Math.max(0, Math.round(Number(payload.unit_price)));
      }

      const subtotal = Math.round(quantity * unitPrice);
      const discount = Math.max(0, Math.round(Number(payload.discount ?? existing.discount)));
      const additionalFee = Math.max(
        0,
        Math.round(Number(payload.additional_fee ?? payload.extra_fee ?? existing.additionalFee))
      );
      const grandTotal = Math.max(0, subtotal - discount + additionalFee);
      const paidAmount = Math.min(grandTotal, existing.paidAmount);
      const remainingAmount = Math.max(0, grandTotal - paidAmount);
      const paymentStatus = computePaymentStatusFromAmounts(grandTotal, paidAmount);

      const updatedRows = await tx
        .update(transactions)
        .set({
          customerNameSnapshot: customerName,
          customerPhoneSnapshot: customerWhatsapp,
          serviceId,
          serviceNameSummary: serviceName,
          quantity,
          unit,
          unitPrice,
          subtotal,
          discount,
          additionalFee,
          grandTotal,
          paidAmount,
          remainingAmount,
          paymentStatus,
          paymentMethod: String(payload.payment_method ?? existing.paymentMethod).trim(),
          orderStatus: String(payload.order_status ?? existing.orderStatus),
          notes: String(payload.notes ?? existing.notes).trim(),
          updatedAt: new Date(),
        })
        .where(eq(transactions.id, id))
        .returning();

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'UPDATE_TRANSACTION',
        entityType: 'transaction',
        entityId: id,
        details: `${existing.invoiceNumber} diperbarui oleh ${user.name}`,
      });

      return serializeTransaction(updatedRows[0]);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateTransaction failed:', error);
    throw new Error('Gagal memperbarui transaksi.', { cause: error });
  }
}

export async function updateTransactionStatus(
  id: number,
  orderStatus: string,
  user: PublicUser
) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);
      if (existingRows.length === 0) {
        throw new AppError('Transaksi tidak ditemukan.', 404);
      }
      const existing = existingRows[0];

      const updated = await tx
        .update(transactions)
        .set({
          orderStatus,
          updatedAt: new Date(),
        })
        .where(eq(transactions.id, id))
        .returning();

      if (orderStatus === 'Siap diambil' && existing.orderStatus !== 'Siap diambil') {
        await createNotification(tx, {
          type: 'ORDER_READY',
          title: `Pesanan Siap Diambil (${existing.invoiceNumber})`,
          message: `Cucian milik ${existing.customerNameSnapshot} sudah selesai dan siap diambil.`,
          referenceType: 'transaction',
          referenceId: id,
        });
      }

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'UPDATE_ORDER_STATUS',
        entityType: 'transaction',
        entityId: id,
        details: `${existing.invoiceNumber}: ${existing.orderStatus} -> ${orderStatus}`,
      });

      return serializeTransaction(updated[0]);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateTransactionStatus failed:', error);
    throw new Error('Gagal memperbarui status cucian.', { cause: error });
  }
}

export async function recordTransactionPayment(
  transactionId: number,
  payload: {
    amount?: number;
    paid_amount?: number;
    payment_status?: string;
    payment_method: string;
    payment_date?: string;
    reference_number?: string;
    notes?: string;
  },
  user: PublicUser
) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, transactionId))
        .limit(1);
      if (existingRows.length === 0) {
        throw new AppError('Transaksi tidak ditemukan.', 404);
      }
      const existing = existingRows[0];
      const now = getJakartaDateTimeString();
      const paymentDate = payload.payment_date?.trim() || now;

      // Determine payment delta so Payments table never double-counts income
      let paymentDelta = 0;
      let nextPaidAmount = existing.paidAmount;

      if (payload.amount !== undefined) {
        const amt = Math.round(payload.amount);
        if (amt <= 0) {
          throw new AppError('Nominal pembayaran harus lebih dari Rp0.', 400);
        }
        if (existing.paidAmount + amt > existing.grandTotal) {
          throw new AppError(
            `Pembayaran melebihi sisa tagihan (Sisa: Rp${existing.remainingAmount.toLocaleString('id-ID')}).`,
            400
          );
        }
        paymentDelta = amt;
        nextPaidAmount = existing.paidAmount + amt;
      } else {
        const targetStatus = toCanonicalPaymentStatus(payload.payment_status ?? 'Lunas');
        let targetPaid = existing.grandTotal;
        if (targetStatus === 'UNPAID') {
          targetPaid = 0;
        } else if (targetStatus === 'PARTIAL') {
          targetPaid = Math.min(
            existing.grandTotal,
            Math.max(0, Math.round(Number(payload.paid_amount) || 0))
          );
        }
        paymentDelta = targetPaid - existing.paidAmount;
        nextPaidAmount = targetPaid;
      }

      const nextRemaining = Math.max(0, existing.grandTotal - nextPaidAmount);
      const nextStatus = computePaymentStatusFromAmounts(existing.grandTotal, nextPaidAmount);

      if (paymentDelta > 0) {
        await tx.insert(payments).values({
          transactionId,
          amount: paymentDelta,
          paymentMethod: payload.payment_method.trim(),
          paymentDate,
          referenceNumber: (payload.reference_number || '').trim(),
          notes:
            payload.notes?.trim() ||
            (nextStatus === 'PAID' ? 'Pelunasan tagihan' : 'Pembayaran sebagian (DP)'),
          userId: user.id,
        });

        await createNotification(tx, {
          type: 'PAYMENT_RECORDED',
          title: `Pembayaran Dicatat (${existing.invoiceNumber})`,
          message: `Diterima Rp${paymentDelta.toLocaleString('id-ID')} via ${payload.payment_method.trim()}. Status: ${toUiPaymentStatus(nextStatus)}.`,
          referenceType: 'transaction',
          referenceId: transactionId,
        });
      }

      const updatedRows = await tx
        .update(transactions)
        .set({
          paidAmount: nextPaidAmount,
          remainingAmount: nextRemaining,
          paymentStatus: nextStatus,
          paymentMethod: payload.payment_method.trim(),
          updatedAt: new Date(),
        })
        .where(eq(transactions.id, transactionId))
        .returning();

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'RECORD_PAYMENT',
        entityType: 'payment',
        entityId: transactionId,
        details: `${existing.invoiceNumber}: dibayar total Rp${nextPaidAmount}/${existing.grandTotal} (${nextStatus})`,
      });

      const paymentRows = await tx
        .select()
        .from(payments)
        .where(eq(payments.transactionId, transactionId))
        .orderBy(desc(payments.id));

      return serializeTransaction(updatedRows[0], undefined, paymentRows);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('recordTransactionPayment failed:', error);
    throw new Error('Gagal mencatat pembayaran.', { cause: error });
  }
}

export async function deleteTransaction(id: number, user: PublicUser) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);
      if (existingRows.length === 0) {
        throw new AppError('Transaksi tidak ditemukan.', 404);
      }
      await tx.delete(transactions).where(eq(transactions.id, id));
      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'DELETE_TRANSACTION',
        entityType: 'transaction',
        entityId: id,
        details: `Menghapus nota ${existingRows[0].invoiceNumber}`,
      });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteTransaction failed:', error);
    throw new Error('Gagal menghapus transaksi.', { cause: error });
  }
}

export async function checkAndCreateOverdueNotifications(): Promise<void> {
  try {
    const today = getJakartaDateString();
    // Flag orders older than 3 days that are still pending pickup/processing
    const overdueDate = new Date();
    overdueDate.setUTCDate(overdueDate.getUTCDate() - 3);
    const cutoff = overdueDate.toISOString().slice(0, 10);

    const overdueOrders = await db
      .select()
      .from(transactions)
      .where(
        and(
          lte(transactions.transactionDay, cutoff),
          or(
            eq(transactions.orderStatus, 'Menunggu antrean'),
            eq(transactions.orderStatus, 'Sedang dicuci'),
            eq(transactions.orderStatus, 'Sedang dikeringkan'),
            eq(transactions.orderStatus, 'Sedang disetrika')
          )
        )
      )
      .limit(10);

    if (overdueOrders.length === 0) return;

    for (const order of overdueOrders) {
      await createNotification(db, {
        type: 'ORDER_OVERDUE',
        title: `Pesanan Terlambat (${order.invoiceNumber})`,
        message: `Pesanan ${order.customerNameSnapshot} sejak ${order.transactionDay} masih berstatus "${order.orderStatus}" per ${today}.`,
        referenceType: 'transaction',
        referenceId: order.id,
      });
    }
  } catch (error) {
    console.error('Overdue check skipped:', error);
  }
}
