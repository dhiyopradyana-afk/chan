import { and, asc, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  expenseCategories,
  expenses,
  inventory,
  inventoryMovements,
} from '../db/schema.ts';
import type { PublicUser } from '../db/users.ts';
import { AppError, isValidImageSource, resolveDateRange } from '../utils/apiResponse.ts';
import { getJakartaDateString } from '../utils/laundryLogic.ts';
import { createNotification, recordAuditLog } from './auditService.ts';

export function serializeExpenseCategory(row: typeof expenseCategories.$inferSelect) {
  return {
    id: row.id,
    name: row.categoryName,
    category_name: row.categoryName,
    description: row.description,
    is_active: row.isActive ? 1 : 0,
    active: row.isActive,
    is_default: row.isDefault ? 1 : 0,
    created_at: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updated_at: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function serializeExpense(row: typeof expenses.$inferSelect) {
  return {
    id: row.id,
    category_id: row.categoryId,
    category_name: row.categoryNameSnapshot,
    item_name: row.itemName,
    quantity: row.quantity,
    unit: row.unit,
    unit_price: row.unitPrice,
    total_cost: row.totalAmount,
    total_amount: row.totalAmount,
    expense_date: row.expenseDate,
    notes: row.description,
    description: row.description,
    proof_image: row.receiptImage,
    receipt_image: row.receiptImage,
    user_id: row.userId,
    created_by: row.createdByName,
    created_at: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updated_at: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export async function listExpenseCategories(includeInactive = false) {
  try {
    const rows = await db
      .select()
      .from(expenseCategories)
      .where(includeInactive ? undefined : eq(expenseCategories.isActive, true))
      .orderBy(asc(expenseCategories.id));
    return rows.map(serializeExpenseCategory);
  } catch (error) {
    console.error('listExpenseCategories failed:', error);
    throw new Error('Gagal memuat kategori pengeluaran.', { cause: error });
  }
}

export async function createExpenseCategory(payload: {
  name?: string;
  category_name?: string;
  description?: string;
}) {
  const categoryName = (payload.category_name || payload.name || '').trim();
  if (categoryName.length < 2) {
    throw new AppError('Nama kategori minimal 2 karakter.', 400);
  }
  try {
    const dup = await db
      .select()
      .from(expenseCategories)
      .where(ilike(expenseCategories.categoryName, categoryName))
      .limit(1);
    if (dup.length > 0) {
      throw new AppError('Kategori tersebut sudah ada.', 409);
    }
    const inserted = await db
      .insert(expenseCategories)
      .values({
        categoryName,
        description: (payload.description || '').trim(),
        isActive: true,
        isDefault: false,
      })
      .returning();
    return serializeExpenseCategory(inserted[0]);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createExpenseCategory failed:', error);
    throw new Error('Gagal menambahkan kategori pengeluaran.', { cause: error });
  }
}

export async function updateExpenseCategory(
  id: number,
  payload: { name?: string; category_name?: string; description?: string; is_active?: boolean }
) {
  const categoryName = (payload.category_name || payload.name || '').trim();
  if (categoryName.length < 2) {
    throw new AppError('Nama kategori minimal 2 karakter.', 400);
  }
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, id))
        .limit(1);
      if (existing.length === 0) {
        throw new AppError('Kategori tidak ditemukan.', 404);
      }
      const updated = await tx
        .update(expenseCategories)
        .set({
          categoryName,
          description: payload.description ?? existing[0].description,
          isActive: payload.is_active ?? existing[0].isActive,
          updatedAt: new Date(),
        })
        .where(eq(expenseCategories.id, id))
        .returning();

      await tx
        .update(expenses)
        .set({ categoryNameSnapshot: categoryName, updatedAt: new Date() })
        .where(eq(expenses.categoryId, id));

      return serializeExpenseCategory(updated[0]);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateExpenseCategory failed:', error);
    throw new Error('Gagal memperbarui kategori.', { cause: error });
  }
}

export async function deleteExpenseCategory(
  id: number,
  options?: { replacement_category_id?: number; deactivate?: boolean }
) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, id))
        .limit(1);
      if (existing.length === 0) {
        throw new AppError('Kategori tidak ditemukan.', 404);
      }

      const usageRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(expenses)
        .where(eq(expenses.categoryId, id));
      const inUseCount = usageRows[0]?.count ?? 0;

      if (inUseCount > 0) {
        if (options?.replacement_category_id) {
          if (options.replacement_category_id === id) {
            throw new AppError('Kategori pengganti harus berbeda.', 400);
          }
          const replacement = await tx
            .select()
            .from(expenseCategories)
            .where(eq(expenseCategories.id, options.replacement_category_id))
            .limit(1);
          if (replacement.length === 0) {
            throw new AppError('Kategori pengganti tidak ditemukan.', 404);
          }
          await tx
            .update(expenses)
            .set({
              categoryId: replacement[0].id,
              categoryNameSnapshot: replacement[0].categoryName,
              updatedAt: new Date(),
            })
            .where(eq(expenses.categoryId, id));
        } else if (options?.deactivate) {
          await tx
            .update(expenseCategories)
            .set({ isActive: false, updatedAt: new Date() })
            .where(eq(expenseCategories.id, id));
          return { action: 'deactivated', id };
        } else {
          throw new AppError(
            `Kategori "${existing[0].categoryName}" masih digunakan pada ${inUseCount} catatan pengeluaran. Pilih kategori pengganti atau nonaktifkan kategori.`,
            409
          );
        }
      }

      await tx.delete(expenseCategories).where(eq(expenseCategories.id, id));
      return { action: 'deleted', id };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteExpenseCategory failed:', error);
    throw new Error('Gagal menghapus kategori pengeluaran.', { cause: error });
  }
}

export async function listExpenses(filters: {
  from?: string;
  to?: string;
  start_date?: string;
  end_date?: string;
  period?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  category?: string;
  category_id?: number;
  search?: string;
  item_name?: string;
}) {
  try {
    const conditions = [];
    const hasDateFilter =
      filters.from ||
      filters.to ||
      filters.start_date ||
      filters.end_date ||
      filters.period;

    if (hasDateFilter) {
      const { startDate, endDate } = resolveDateRange(filters);
      conditions.push(gte(expenses.expenseDate, startDate));
      conditions.push(lte(expenses.expenseDate, endDate));
    }
    if (filters.category_id) {
      conditions.push(eq(expenses.categoryId, filters.category_id));
    } else if (filters.category && filters.category !== 'ALL') {
      conditions.push(eq(expenses.categoryNameSnapshot, filters.category));
    }

    const q = (filters.search || filters.item_name || '').trim();
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(expenses.itemName, pattern),
          ilike(expenses.categoryNameSnapshot, pattern),
          ilike(expenses.description, pattern)
        )
      );
    }

    const rows = await db
      .select()
      .from(expenses)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(expenses.expenseDate), desc(expenses.id));

    return rows.map(serializeExpense);
  } catch (error) {
    console.error('listExpenses failed:', error);
    throw new Error('Gagal memuat data pengeluaran.', { cause: error });
  }
}

export async function getExpenseById(id: number) {
  try {
    const rows = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    if (rows.length === 0) {
      throw new AppError('Data pengeluaran tidak ditemukan.', 404);
    }
    return serializeExpense(rows[0]);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getExpenseById failed:', error);
    throw new Error('Gagal memuat detail pengeluaran.', { cause: error });
  }
}

export async function createExpense(
  payload: {
    item_name: string;
    category_id?: number | null;
    category_name?: string;
    quantity: number;
    unit: string;
    unit_price?: number;
    unit_cost?: number;
    expense_date?: string;
    notes?: string;
    description?: string;
    proof_image?: string;
    receipt_image?: string;
    inventory_id?: number | null;
    add_to_inventory?: boolean;
  },
  user: PublicUser
) {
  const proofImage = (payload.receipt_image ?? payload.proof_image ?? '').trim();
  if (!isValidImageSource(proofImage)) {
    throw new AppError('Format foto bukti pembayaran tidak valid (PNG/JPG/WEBP).', 400);
  }

  const quantity = Number(payload.quantity);
  const rawPrice = payload.unit_price ?? payload.unit_cost;
  if (rawPrice === undefined || !Number.isFinite(Number(rawPrice)) || Number(rawPrice) < 0) {
    throw new AppError('Harga satuan wajib diisi dan tidak boleh negatif.', 400);
  }
  const unitPrice = Math.max(0, Math.round(Number(rawPrice)));
  const totalAmount = Math.round(quantity * unitPrice);
  const expenseDate = (payload.expense_date || getJakartaDateString()).slice(0, 10);
  const description = (payload.description ?? payload.notes ?? '').trim();

  try {
    return await db.transaction(async (tx) => {
      let resolvedCategoryId: number | null = payload.category_id ?? null;
      let categoryName = (payload.category_name || '').trim();

      if (resolvedCategoryId) {
        const cats = await tx
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.id, resolvedCategoryId))
          .limit(1);
        if (cats.length > 0) {
          resolvedCategoryId = cats[0].id;
          categoryName = cats[0].categoryName;
        }
      }
      if (!categoryName) {
        throw new AppError('Kategori pengeluaran wajib dipilih.', 400);
      }

      const inserted = await tx
        .insert(expenses)
        .values({
          categoryId: resolvedCategoryId,
          categoryNameSnapshot: categoryName,
          itemName: payload.item_name.trim(),
          quantity,
          unit: payload.unit.trim(),
          unitPrice,
          totalAmount,
          expenseDate,
          description,
          receiptImage: proofImage,
          userId: user.id,
          createdByName: user.name,
        })
        .returning();

      const createdExp = inserted[0];

      // Optional linked inventory restock (single atomic transaction, linked via reference_type='EXPENSE')
      if (payload.add_to_inventory || payload.inventory_id) {
        if (payload.inventory_id) {
          const invRows = await tx
            .select()
            .from(inventory)
            .where(eq(inventory.id, payload.inventory_id))
            .limit(1);
          if (invRows.length === 0) {
            throw new AppError('Barang stok terkait tidak ditemukan.', 404);
          }
          const item = invRows[0];
          const nextQty = Number((item.stockQuantity + quantity).toFixed(3));
          await tx
            .update(inventory)
            .set({
              stockQuantity: nextQty,
              purchasePrice: unitPrice > 0 ? unitPrice : item.purchasePrice,
              updatedAt: new Date(),
            })
            .where(eq(inventory.id, item.id));

          await tx.insert(inventoryMovements).values({
            inventoryId: item.id,
            itemNameSnapshot: item.itemName,
            movementType: 'IN',
            quantity,
            referenceType: 'EXPENSE',
            referenceId: createdExp.id,
            description: `Pembelian stok dari pengeluaran #${createdExp.id}`,
            userId: user.id,
            createdByName: user.name,
          });
        } else {
          const newInv = await tx
            .insert(inventory)
            .values({
              itemName: payload.item_name.trim(),
              categoryId: resolvedCategoryId,
              categoryName,
              stockQuantity: quantity,
              unit: payload.unit.trim(),
              minimumStock: 1,
              purchasePrice: unitPrice,
            })
            .returning();

          await tx.insert(inventoryMovements).values({
            inventoryId: newInv[0].id,
            itemNameSnapshot: newInv[0].itemName,
            movementType: 'IN',
            quantity,
            referenceType: 'EXPENSE',
            referenceId: createdExp.id,
            description: `Stok baru dari pengeluaran #${createdExp.id}`,
            userId: user.id,
            createdByName: user.name,
          });
        }
      }

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'CREATE_EXPENSE',
        entityType: 'expense',
        entityId: createdExp.id,
        details: `${createdExp.itemName} (${categoryName}) · Rp${totalAmount}`,
      });

      if (totalAmount >= 500000) {
        await createNotification(tx, {
          type: 'PAYMENT_RECORDED',
          title: 'Pengeluaran Besar Dicatat',
          message: `${createdExp.itemName} sebesar Rp${totalAmount.toLocaleString('id-ID')} dicatat oleh ${user.name}.`,
          referenceType: 'expense',
          referenceId: createdExp.id,
        });
      }

      return serializeExpense(createdExp);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createExpense failed:', error);
    throw new Error('Gagal mencatat pengeluaran.', { cause: error });
  }
}

export async function updateExpense(
  id: number,
  payload: Record<string, unknown>,
  user: PublicUser
) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(expenses).where(eq(expenses.id, id)).limit(1);
      if (existingRows.length === 0) {
        throw new AppError('Data pengeluaran tidak ditemukan.', 404);
      }
      const existing = existingRows[0];

      const itemName = String(payload.item_name ?? existing.itemName).trim();
      const quantity = Number(payload.quantity ?? existing.quantity);
      const unit = String(payload.unit ?? existing.unit).trim();
      const unitPrice = Math.max(
        0,
        Math.round(Number(payload.unit_price ?? payload.unit_cost ?? existing.unitPrice))
      );
      const expenseDate = String(payload.expense_date ?? existing.expenseDate).slice(0, 10);
      const description = String(
        payload.description ?? payload.notes ?? existing.description
      ).trim();
      const proofImage =
        payload.receipt_image !== undefined || payload.proof_image !== undefined
          ? String(payload.receipt_image ?? payload.proof_image ?? '').trim()
          : existing.receiptImage;

      if (itemName.length < 2 || !Number.isFinite(quantity) || quantity <= 0 || !unit) {
        throw new AppError('Data pengeluaran tidak valid.', 400);
      }
      if (!isValidImageSource(proofImage)) {
        throw new AppError('Format foto bukti pembayaran tidak valid.', 400);
      }

      let categoryId = existing.categoryId;
      let categoryName = String(payload.category_name ?? existing.categoryNameSnapshot).trim();
      if (payload.category_id) {
        const cats = await tx
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.id, Number(payload.category_id)))
          .limit(1);
        if (cats.length > 0) {
          categoryId = cats[0].id;
          categoryName = cats[0].categoryName;
        }
      }

      const totalAmount = Math.round(quantity * unitPrice);

      const updated = await tx
        .update(expenses)
        .set({
          categoryId,
          categoryNameSnapshot: categoryName,
          itemName,
          quantity,
          unit,
          unitPrice,
          totalAmount,
          expenseDate,
          description,
          receiptImage: proofImage,
          updatedAt: new Date(),
        })
        .where(eq(expenses.id, id))
        .returning();

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'UPDATE_EXPENSE',
        entityType: 'expense',
        entityId: id,
        details: `${itemName} diperbarui menjadi Rp${totalAmount}`,
      });

      return serializeExpense(updated[0]);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateExpense failed:', error);
    throw new Error('Gagal memperbarui pengeluaran.', { cause: error });
  }
}

export async function deleteExpense(id: number, user: PublicUser) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx.select().from(expenses).where(eq(expenses.id, id)).limit(1);
      if (existing.length === 0) {
        throw new AppError('Data pengeluaran tidak ditemukan.', 404);
      }
      await tx.delete(expenses).where(eq(expenses.id, id));
      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'DELETE_EXPENSE',
        entityType: 'expense',
        entityId: id,
        details: `Menghapus pengeluaran "${existing[0].itemName}"`,
      });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteExpense failed:', error);
    throw new Error('Gagal menghapus pengeluaran.', { cause: error });
  }
}
