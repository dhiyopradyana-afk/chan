import { asc, desc, eq, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  expenseCategories,
  expenses,
  inventory,
  inventoryMovements,
} from '../db/schema.ts';
import type { PublicUser } from '../db/users.ts';
import { AppError } from '../utils/apiResponse.ts';
import { getJakartaDateString } from '../utils/laundryLogic.ts';
import { createNotification, recordAuditLog } from './auditService.ts';

export function serializeInventoryItem(row: typeof inventory.$inferSelect) {
  return {
    id: row.id,
    name: row.itemName,
    item_name: row.itemName,
    category_id: row.categoryId,
    category: row.categoryName,
    stock: row.stockQuantity,
    stock_quantity: row.stockQuantity,
    unit: row.unit,
    min_stock: row.minimumStock,
    minimum_stock: row.minimumStock,
    unit_cost: row.purchasePrice,
    purchase_price: row.purchasePrice,
    updated_at: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
    created_at: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

export function serializeInventoryMovement(row: typeof inventoryMovements.$inferSelect) {
  return {
    id: row.id,
    item_id: row.inventoryId,
    inventory_id: row.inventoryId,
    item_name: row.itemNameSnapshot,
    type: row.movementType === 'OUT' ? ('keluar' as const) : ('masuk' as const),
    movement_type: row.movementType,
    quantity: row.quantity,
    reference_type: row.referenceType,
    reference_id: row.referenceId,
    note: row.description,
    description: row.description,
    user_id: row.userId,
    created_by: row.createdByName,
    created_at:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString().replace('T', ' ').slice(0, 19)
        : String(row.createdAt),
  };
}

export async function listInventoryAndLogs() {
  try {
    const [itemRows, logRows] = await Promise.all([
      db.select().from(inventory).orderBy(asc(inventory.itemName)),
      db.select().from(inventoryMovements).orderBy(desc(inventoryMovements.id)).limit(100),
    ]);
    return {
      items: itemRows.map(serializeInventoryItem),
      logs: logRows.map(serializeInventoryMovement),
    };
  } catch (error) {
    console.error('listInventoryAndLogs failed:', error);
    throw new Error('Gagal memuat data stok barang.', { cause: error });
  }
}

export async function getInventoryById(id: number) {
  try {
    const rows = await db.select().from(inventory).where(eq(inventory.id, id)).limit(1);
    if (rows.length === 0) {
      throw new AppError('Barang persediaan tidak ditemukan.', 404);
    }
    const movements = await db
      .select()
      .from(inventoryMovements)
      .where(eq(inventoryMovements.inventoryId, id))
      .orderBy(desc(inventoryMovements.id));
    return {
      ...serializeInventoryItem(rows[0]),
      movements: movements.map(serializeInventoryMovement),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('getInventoryById failed:', error);
    throw new Error('Gagal memuat detail barang.', { cause: error });
  }
}

export async function listLowStockItems() {
  try {
    const rows = await db
      .select()
      .from(inventory)
      .where(lte(inventory.stockQuantity, inventory.minimumStock))
      .orderBy(asc(inventory.stockQuantity));
    return rows.map(serializeInventoryItem);
  } catch (error) {
    console.error('listLowStockItems failed:', error);
    throw new Error('Gagal memuat daftar stok menipis.', { cause: error });
  }
}

export async function listMovements(inventoryId?: number) {
  try {
    const rows = await db
      .select()
      .from(inventoryMovements)
      .where(inventoryId ? eq(inventoryMovements.inventoryId, inventoryId) : undefined)
      .orderBy(desc(inventoryMovements.id))
      .limit(200);
    return rows.map(serializeInventoryMovement);
  } catch (error) {
    console.error('listMovements failed:', error);
    throw new Error('Gagal memuat riwayat mutasi stok.', { cause: error });
  }
}

export async function createInventoryItem(
  payload: {
    name?: string;
    item_name?: string;
    category?: string;
    category_id?: number | null;
    stock?: number;
    stock_quantity?: number;
    unit: string;
    min_stock?: number;
    minimum_stock?: number;
    unit_cost?: number;
    purchase_price?: number;
  },
  user: PublicUser
) {
  const itemName = (payload.item_name || payload.name || '').trim();
  if (itemName.length < 2) {
    throw new AppError('Nama barang minimal 2 karakter.', 400);
  }
  const stockQuantity = Math.max(0, Number(payload.stock_quantity ?? payload.stock ?? 0));
  const minimumStock = Math.max(0, Number(payload.minimum_stock ?? payload.min_stock ?? 0));
  const purchasePrice = Math.max(0, Math.round(Number(payload.purchase_price ?? payload.unit_cost ?? 0)));
  const categoryName = (payload.category || 'Lain-lain').trim();

  try {
    return await db.transaction(async (tx) => {
      let categoryId = payload.category_id ?? null;
      if (!categoryId && categoryName) {
        const matchedCat = await tx
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.categoryName, categoryName))
          .limit(1);
        if (matchedCat.length > 0) {
          categoryId = matchedCat[0].id;
        }
      }

      const inserted = await tx
        .insert(inventory)
        .values({
          itemName,
          categoryId,
          categoryName,
          stockQuantity,
          unit: payload.unit.trim(),
          minimumStock,
          purchasePrice,
        })
        .returning();

      const item = inserted[0];

      if (stockQuantity > 0) {
        await tx.insert(inventoryMovements).values({
          inventoryId: item.id,
          itemNameSnapshot: item.itemName,
          movementType: 'IN',
          quantity: stockQuantity,
          referenceType: 'INITIAL',
          description: 'Stok awal barang baru',
          userId: user.id,
          createdByName: user.name,
        });
      }

      if (stockQuantity <= minimumStock) {
        await createNotification(tx, {
          type: 'LOW_STOCK',
          title: `Stok Hampir Habis: ${item.itemName}`,
          message: `Stok ${item.itemName} tersisa ${stockQuantity} ${item.unit} (batas minimum ${minimumStock} ${item.unit}).`,
          referenceType: 'inventory',
          referenceId: item.id,
        });
      }

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'CREATE_INVENTORY',
        entityType: 'inventory',
        entityId: item.id,
        details: `${item.itemName} (${stockQuantity} ${item.unit})`,
      });

      return serializeInventoryItem(item);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('createInventoryItem failed:', error);
    throw new Error('Gagal menambahkan barang persediaan.', { cause: error });
  }
}

export async function updateInventoryItem(
  id: number,
  payload: Record<string, unknown>,
  user: PublicUser
) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(inventory)
        .where(eq(inventory.id, id))
        .limit(1);
      if (existingRows.length === 0) {
        throw new AppError('Barang tidak ditemukan.', 404);
      }
      const existing = existingRows[0];

      const itemName = String(payload.item_name ?? payload.name ?? existing.itemName).trim();
      const categoryName = String(payload.category ?? existing.categoryName).trim();
      const unit = String(payload.unit ?? existing.unit).trim();
      const minimumStock = Math.max(
        0,
        Number(payload.minimum_stock ?? payload.min_stock ?? existing.minimumStock)
      );
      const purchasePrice = Math.max(
        0,
        Math.round(Number(payload.purchase_price ?? payload.unit_cost ?? existing.purchasePrice))
      );

      if (itemName.length < 2 || !unit) {
        throw new AppError('Data barang tidak valid.', 400);
      }

      const updated = await tx
        .update(inventory)
        .set({
          itemName,
          categoryName,
          unit,
          minimumStock,
          purchasePrice,
          updatedAt: new Date(),
        })
        .where(eq(inventory.id, id))
        .returning();

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'UPDATE_INVENTORY',
        entityType: 'inventory',
        entityId: id,
        details: `${itemName} diperbarui`,
      });

      return serializeInventoryItem(updated[0]);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('updateInventoryItem failed:', error);
    throw new Error('Gagal memperbarui barang.', { cause: error });
  }
}

export async function applyInventoryMovement(
  inventoryId: number,
  payload: {
    type?: string;
    movement_type?: string;
    quantity: number;
    note?: string;
    description?: string;
    allow_negative?: boolean;
    record_expense?: boolean;
    unit_price?: number;
    expense_date?: string;
  },
  user: PublicUser
) {
  const rawType = String(payload.movement_type ?? payload.type ?? 'IN').toUpperCase();
  const movementType: 'IN' | 'OUT' | 'ADJUSTMENT' =
    rawType === 'KELUAR' || rawType === 'OUT'
      ? 'OUT'
      : rawType === 'ADJUSTMENT'
      ? 'ADJUSTMENT'
      : 'IN';

  const quantity = Number(payload.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new AppError('Jumlah mutasi stok harus lebih dari 0.', 400);
  }

  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(inventory)
        .where(eq(inventory.id, inventoryId))
        .limit(1);
      if (existingRows.length === 0) {
        throw new AppError('Barang tidak ditemukan.', 404);
      }
      const existing = existingRows[0];

      let nextStock = existing.stockQuantity;
      if (movementType === 'IN') {
        nextStock = Number((existing.stockQuantity + quantity).toFixed(3));
      } else if (movementType === 'OUT') {
        nextStock = Number((existing.stockQuantity - quantity).toFixed(3));
        if (nextStock < 0 && !payload.allow_negative) {
          throw new AppError(
            `Stok tidak mencukupi. Stok tersedia saat ini: ${existing.stockQuantity} ${existing.unit}.`,
            400
          );
        }
      } else {
        // ADJUSTMENT sets exact stock quantity
        nextStock = Number(quantity.toFixed(3));
      }

      const description =
        (payload.description ?? payload.note ?? '').trim() ||
        (movementType === 'IN'
          ? 'Penambahan stok masuk'
          : movementType === 'OUT'
          ? 'Pemakaian stok operasional'
          : 'Penyesuaian stok opname');

      const updated = await tx
        .update(inventory)
        .set({ stockQuantity: nextStock, updatedAt: new Date() })
        .where(eq(inventory.id, inventoryId))
        .returning();

      let referenceType = 'MANUAL';
      let referenceId: number | null = null;

      // Optional linked expense on stock-in (prevents double recording)
      if (movementType === 'IN' && payload.record_expense) {
        const unitPrice = Math.max(
          0,
          Math.round(Number(payload.unit_price ?? existing.purchasePrice))
        );
        const totalAmount = Math.round(quantity * unitPrice);
        const insertedExp = await tx
          .insert(expenses)
          .values({
            categoryId: existing.categoryId,
            categoryNameSnapshot: existing.categoryName || 'Lain-lain',
            itemName: existing.itemName,
            quantity,
            unit: existing.unit,
            unitPrice,
            totalAmount,
            expenseDate: (payload.expense_date || getJakartaDateString()).slice(0, 10),
            description: `Pembelian stok: ${description}`,
            receiptImage: '',
            userId: user.id,
            createdByName: user.name,
          })
          .returning();

        referenceType = 'EXPENSE';
        referenceId = insertedExp[0].id;
      }

      await tx.insert(inventoryMovements).values({
        inventoryId,
        itemNameSnapshot: existing.itemName,
        movementType,
        quantity,
        referenceType,
        referenceId,
        description,
        userId: user.id,
        createdByName: user.name,
      });

      if (nextStock <= existing.minimumStock) {
        await createNotification(tx, {
          type: 'LOW_STOCK',
          title: `Stok Hampir Habis: ${existing.itemName}`,
          message: `Stok ${existing.itemName} tersisa ${nextStock} ${existing.unit} (batas minimum ${existing.minimumStock} ${existing.unit}).`,
          referenceType: 'inventory',
          referenceId: inventoryId,
        });
      }

      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: `INVENTORY_${movementType}`,
        entityType: 'inventory',
        entityId: inventoryId,
        details: `${existing.itemName}: ${existing.stockQuantity} -> ${nextStock} ${existing.unit}`,
      });

      return serializeInventoryItem(updated[0]);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('applyInventoryMovement failed:', error);
    throw new Error('Gagal mencatat mutasi stok.', { cause: error });
  }
}

export async function deleteInventoryItem(id: number, user: PublicUser) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx.select().from(inventory).where(eq(inventory.id, id)).limit(1);
      if (existing.length === 0) {
        throw new AppError('Barang tidak ditemukan.', 404);
      }
      await tx.delete(inventory).where(eq(inventory.id, id));
      await recordAuditLog(tx, {
        userId: user.id,
        userName: user.name,
        action: 'DELETE_INVENTORY',
        entityType: 'inventory',
        entityId: id,
        details: `Menghapus barang "${existing[0].itemName}"`,
      });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('deleteInventoryItem failed:', error);
    throw new Error('Gagal menghapus barang.', { cause: error });
  }
}
