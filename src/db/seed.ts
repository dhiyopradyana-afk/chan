import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  customers,
  expenseCategories,
  inventory,
  inventoryMovements,
  services,
  settings,
} from './schema.ts';

declare global {
  var _elsirSeedPromise: Promise<void> | undefined;
  var _elsirSeeded: boolean | undefined;
}

const DEFAULT_SERVICES = [
  {
    serviceName: 'Cuci Kering',
    description: 'Cuci bersih dan pengeringan mesin tanpa setrika',
    price: 5000,
    unit: 'kg',
    estimatedDuration: '24 jam',
  },
  {
    serviceName: 'Cuci Setrika',
    description: 'Cuci bersih, pengeringan, setrika uap, dan lipat rapi',
    price: 7000,
    unit: 'kg',
    estimatedDuration: '48 jam',
  },
  {
    serviceName: 'Setrika Saja',
    description: 'Setrika uap dan parfum laundry siap pakai',
    price: 4500,
    unit: 'kg',
    estimatedDuration: '24 jam',
  },
  {
    serviceName: 'Cuci Express',
    description: 'Layanan prioritas selesai dalam 6 jam',
    price: 12000,
    unit: 'kg',
    estimatedDuration: '6 jam',
  },
  {
    serviceName: 'Cuci Bedcover',
    description: 'Cuci khusus selimut tebal dan bedcover',
    price: 25000,
    unit: 'pcs',
    estimatedDuration: '2 hari',
  },
  {
    serviceName: 'Cuci Sepatu',
    description: 'Deep cleaning sepatu kanvas, kulit, dan sneakers',
    price: 30000,
    unit: 'pasang',
    estimatedDuration: '2 hari',
  },
];

const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Gas', desc: 'Gas LPG untuk mesin pengering dan boiler setrika' },
  { name: 'Sabun', desc: 'Deterjen cair, bubuk, dan penghilang noda' },
  { name: 'Parfum', desc: 'Parfum laundry finishing' },
  { name: 'Pewangi', desc: 'Pelembut dan pewangi pakaian saat pembilasan' },
  { name: 'Plastik', desc: 'Plastik packing, hanger, dan lakban' },
  { name: 'Listrik', desc: 'Tagihan token atau listrik bulanan' },
  { name: 'Air', desc: 'Tagihan PDAM atau kebutuhan air operasional' },
  { name: 'Gaji', desc: 'Gaji karyawan, kasir, dan operator laundry' },
  { name: 'Perawatan Mesin', desc: 'Servis mesin cuci, pengering, dan setrika uap' },
  { name: 'Transportasi', desc: 'Ongkos kurir antar-jemput dan BBM' },
  { name: 'Lain-lain', desc: 'Pengeluaran operasional lainnya' },
];

async function runSeedInternal(): Promise<void> {
  // 1. Settings row
  const settingsCount = await db.select({ count: sql<number>`count(*)::int` }).from(settings);
  if ((settingsCount[0]?.count ?? 0) === 0) {
    await db.insert(settings).values({
      businessName: 'Elsir Laundry',
      businessLogo: '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
      businessAddress: 'Jl. Melati Raya No. 24, Jakarta Selatan',
      businessPhone: '081280009000',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      receiptHeader: 'Layanan Laundry Cepat, Bersih & Wangi',
      receiptFooter:
        'Terima kasih telah mempercayakan cucian Anda kepada kami. Pengambilan wajib membawa nota.',
      paymentMethodsJson: JSON.stringify(['Tunai', 'Transfer', 'QRIS']),
      unitsJson: JSON.stringify(['kg', 'pcs', 'pasang', 'meter']),
    });
  }

  // 2. Default services
  const servicesCount = await db.select({ count: sql<number>`count(*)::int` }).from(services);
  if ((servicesCount[0]?.count ?? 0) === 0) {
    await db.insert(services).values(
      DEFAULT_SERVICES.map((svc) => ({
        serviceName: svc.serviceName,
        description: svc.description,
        price: svc.price,
        unit: svc.unit,
        estimatedDuration: svc.estimatedDuration,
        isActive: true,
      }))
    );
  }

  // 3. Default 11 expense categories
  const catCount = await db.select({ count: sql<number>`count(*)::int` }).from(expenseCategories);
  let insertedCategories: Array<typeof expenseCategories.$inferSelect> = [];
  if ((catCount[0]?.count ?? 0) === 0) {
    insertedCategories = await db
      .insert(expenseCategories)
      .values(
        DEFAULT_EXPENSE_CATEGORIES.map((cat) => ({
          categoryName: cat.name,
          description: cat.desc,
          isActive: true,
          isDefault: true,
        }))
      )
      .onConflictDoNothing()
      .returning();
  } else {
    insertedCategories = await db.select().from(expenseCategories);
  }

  // 4. Sample customers (only on empty customers table)
  const custCount = await db.select({ count: sql<number>`count(*)::int` }).from(customers);
  if ((custCount[0]?.count ?? 0) === 0) {
    await db.insert(customers).values([
      {
        name: 'Rina Kartika',
        phone: '081234567891',
        address: 'Jl. Kenanga No. 12',
        notes: 'Pisahkan pakaian putih, parfum sakura',
      },
      {
        name: 'Budi Santoso',
        phone: '081398765432',
        address: 'Komplek Griya Asri Blok B4',
        notes: 'Lipat rapi tanpa hanger',
      },
      {
        name: 'Dewi Lestari',
        phone: '085611223344',
        address: 'Jl. Anggrek No. 8',
        notes: 'Antar-jemput sore hari',
      },
    ]);
  }

  // 5. Initial inventory items
  const invCount = await db.select({ count: sql<number>`count(*)::int` }).from(inventory);
  if ((invCount[0]?.count ?? 0) === 0) {
    const findCatId = (name: string) =>
      insertedCategories.find((c) => c.categoryName.toLowerCase() === name.toLowerCase())?.id ?? null;

    const insertedInv = await db
      .insert(inventory)
      .values([
        {
          itemName: 'Gas LPG 12 kg',
          categoryId: findCatId('Gas'),
          categoryName: 'Gas',
          stockQuantity: 4,
          unit: 'pcs',
          minimumStock: 2,
          purchasePrice: 210000,
        },
        {
          itemName: 'Deterjen Cair Konsentrat',
          categoryId: findCatId('Sabun'),
          categoryName: 'Sabun',
          stockQuantity: 18,
          unit: 'liter',
          minimumStock: 5,
          purchasePrice: 22000,
        },
        {
          itemName: 'Parfum Laundry Sakura',
          categoryId: findCatId('Parfum'),
          categoryName: 'Parfum',
          stockQuantity: 3,
          unit: 'liter',
          minimumStock: 4,
          purchasePrice: 45000,
        },
        {
          itemName: 'Plastik Packing HD',
          categoryId: findCatId('Plastik'),
          categoryName: 'Plastik',
          stockQuantity: 25,
          unit: 'pack',
          minimumStock: 5,
          purchasePrice: 18000,
        },
      ])
      .returning();

    if (insertedInv.length > 0) {
      await db.insert(inventoryMovements).values(
        insertedInv.map((item) => ({
          inventoryId: item.id,
          itemNameSnapshot: item.itemName,
          movementType: 'IN',
          quantity: item.stockQuantity,
          referenceType: 'INITIAL',
          description: 'Stok awal operasional',
          createdByName: 'System',
        }))
      );
    }
  }
}

export async function ensureSeeded(): Promise<void> {
  if (global._elsirSeeded) return;
  if (!global._elsirSeedPromise) {
    global._elsirSeedPromise = runSeedInternal()
      .then(() => {
        global._elsirSeeded = true;
      })
      .catch((error) => {
        global._elsirSeedPromise = undefined;
        console.error('Lazy seed error:', error);
        throw new Error('Gagal menginisialisasi data awal database.', { cause: error });
      });
  }
  await global._elsirSeedPromise;
}
