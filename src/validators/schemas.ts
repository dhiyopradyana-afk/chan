import { z } from 'zod';
import { ORDER_STATUSES } from '../utils/laundryLogic.ts';

const safePhoneRegex = /^[0-9+\-\s()]{9,20}$/;

export const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(80).optional(),
  name: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(80).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,32}$/, 'Username harus 3-32 karakter (huruf kecil, angka, titik, atau garis bawah).')
    .optional(),
  email: z.string().trim().toLowerCase().email('Format email tidak valid.').optional(),
  password: z.string().min(6, 'Password minimal 6 karakter.').max(100),
  role: z.enum(['owner', 'admin', 'kasir', 'Owner', 'Admin', 'Kasir']).optional().default('kasir'),
  shop_name: z.string().trim().min(2).max(100).optional(),
  admin_auth_secret: z.string().optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().optional(),
  username: z.string().trim().optional(),
  password: z.string().min(1, 'Password wajib diisi.').max(100),
});

export const firebaseLoginSchema = z.object({
  idToken: z.string().min(10, 'Firebase ID Token wajib disertakan.'),
});

export const updateAccountSchema = z.object({
  full_name: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(80).optional(),
  name: z.string().trim().min(2).max(80).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,32}$/, 'Username harus 3-32 karakter.')
    .optional(),
  email: z.string().trim().toLowerCase().email('Format email tidak valid.').optional(),
  current_password: z.string().optional(),
  new_password: z.string().min(6, 'Password baru minimal 6 karakter.').max(100).optional().or(z.literal('')),
});

export const createUserSchema = z.object({
  full_name: z.string().trim().min(2).max(80).optional(),
  name: z.string().trim().min(2).max(80).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,32}$/, 'Username harus 3-32 karakter.')
    .optional(),
  email: z.string().trim().toLowerCase().email('Format email tidak valid.').optional(),
  password: z.string().min(6, 'Password minimal 6 karakter.').max(100),
  role: z.enum(['owner', 'admin', 'kasir', 'Owner', 'Admin', 'Kasir']).default('kasir'),
});

export const customerSchema = z.object({
  name: z.string().trim().min(2, 'Nama pelanggan minimal 2 karakter.').max(100),
  phone: z.string().trim().regex(safePhoneRegex, 'Nomor telepon/WhatsApp tidak valid (9-15 digit).').optional(),
  whatsapp: z.string().trim().regex(safePhoneRegex, 'Nomor WhatsApp tidak valid (9-15 digit).').optional(),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

export const serviceSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  service_name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(400).optional().default(''),
  price: z.coerce.number().finite().min(0, 'Harga layanan tidak boleh negatif.'),
  unit: z.string().trim().min(1, 'Satuan wajib diisi.').max(30),
  estimated_duration: z.string().trim().min(1, 'Estimasi waktu wajib diisi.').max(60).default('24 jam'),
  is_active: z.union([z.boolean(), z.number()]).optional().default(true),
});

export const transactionDetailItemSchema = z.object({
  service_id: z.coerce.number().int().positive().nullable().optional(),
  custom_service_name: z.string().trim().min(2).max(100).optional(),
  custom_unit: z.string().trim().min(1).max(30).optional(),
  quantity: z.coerce.number().finite().positive('Kuantitas layanan harus lebih dari 0.'),
  unit_price: z.coerce.number().finite().min(0).optional(),
  save_to_services: z.boolean().optional().default(false),
});

export const createTransactionSchema = z.object({
  transaction_date: z.string().trim().optional(),
  customer_id: z.coerce.number().int().positive().nullable().optional(),
  customer_name: z.string().trim().min(2).max(100).optional(),
  customer_whatsapp: z.string().trim().optional(),
  customer_phone: z.string().trim().optional(),
  customer_address: z.string().trim().max(300).optional().default(''),
  // Single-item mode (used by current CashierView)
  is_custom_service: z.boolean().optional().default(false),
  service_id: z.coerce.number().int().positive().nullable().optional(),
  custom_service_name: z.string().trim().max(100).optional(),
  custom_unit: z.string().trim().max(30).optional(),
  save_to_services: z.boolean().optional().default(false),
  quantity: z.coerce.number().finite().positive().optional(),
  unit_price: z.coerce.number().finite().min(0).optional(),
  // Multi-item mode (for REST API multi-service orders)
  details: z.array(transactionDetailItemSchema).min(1).optional(),
  items: z.array(transactionDetailItemSchema).min(1).optional(),
  discount: z.coerce.number().finite().min(0).optional().default(0),
  extra_fee: z.coerce.number().finite().min(0).optional(),
  additional_fee: z.coerce.number().finite().min(0).optional(),
  payment_method: z.string().trim().min(1, 'Metode pembayaran wajib dipilih.').max(50),
  payment_status: z.string().trim().optional().default('PAID'),
  paid_amount: z.coerce.number().finite().min(0).optional().default(0),
  reference_number: z.string().trim().max(100).optional().default(''),
  order_status: z.enum(ORDER_STATUSES as [string, ...string[]]).optional().default('Menunggu antrean'),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateTransactionSchema = z.object({
  customer_id: z.coerce.number().int().positive().nullable().optional(),
  customer_name: z.string().trim().min(2).max(100).optional(),
  customer_whatsapp: z.string().trim().optional(),
  service_id: z.coerce.number().int().positive().nullable().optional(),
  quantity: z.coerce.number().finite().positive().optional(),
  unit_price: z.coerce.number().finite().min(0).optional(),
  details: z.array(transactionDetailItemSchema).min(1).optional(),
  items: z.array(transactionDetailItemSchema).min(1).optional(),
  discount: z.coerce.number().finite().min(0).optional(),
  extra_fee: z.coerce.number().finite().min(0).optional(),
  additional_fee: z.coerce.number().finite().min(0).optional(),
  payment_method: z.string().trim().min(1).max(50).optional(),
  payment_status: z.string().trim().optional(),
  paid_amount: z.coerce.number().finite().min(0).optional(),
  order_status: z.enum(ORDER_STATUSES as [string, ...string[]]).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().finite().positive('Nominal pembayaran harus lebih dari 0.').optional(),
  paid_amount: z.coerce.number().finite().min(0).optional(),
  payment_status: z.string().trim().optional(),
  payment_method: z.string().trim().min(1, 'Metode pembayaran wajib diisi.').max(50),
  payment_date: z.string().trim().optional(),
  reference_number: z.string().trim().max(100).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
});

export const expenseCategorySchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  category_name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(300).optional().default(''),
  is_active: z.boolean().optional().default(true),
});

export const deleteExpenseCategorySchema = z.object({
  replacement_category_id: z.coerce.number().int().positive().optional(),
  deactivate: z.boolean().optional().default(false),
});

export const expenseSchema = z.object({
  item_name: z.string().trim().min(2, 'Nama barang/kebutuhan minimal 2 karakter.').max(120),
  category_id: z.coerce.number().int().positive().nullable().optional(),
  category_name: z.string().trim().max(60).optional(),
  quantity: z.coerce.number().finite().positive('Kuantitas harus lebih dari 0.'),
  unit: z.string().trim().min(1, 'Satuan wajib diisi.').max(30),
  unit_price: z.coerce.number().finite().min(0, 'Harga satuan tidak boleh negatif.').optional(),
  unit_cost: z.coerce.number().finite().min(0, 'Harga satuan tidak boleh negatif.').optional(),
  expense_date: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional(),
  description: z.string().trim().max(500).optional(),
  proof_image: z.string().trim().optional(),
  receipt_image: z.string().trim().optional(),
  // Optional linked inventory restock (prevents double entry)
  inventory_id: z.coerce.number().int().positive().nullable().optional(),
  add_to_inventory: z.boolean().optional().default(false),
});

export const inventorySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  item_name: z.string().trim().min(2).max(120).optional(),
  category: z.string().trim().max(60).optional(),
  category_id: z.coerce.number().int().positive().nullable().optional(),
  stock: z.coerce.number().finite().min(0).optional(),
  stock_quantity: z.coerce.number().finite().min(0).optional(),
  unit: z.string().trim().min(1, 'Satuan barang wajib diisi.').max(30),
  min_stock: z.coerce.number().finite().min(0).optional(),
  minimum_stock: z.coerce.number().finite().min(0).optional(),
  unit_cost: z.coerce.number().finite().min(0).optional(),
  purchase_price: z.coerce.number().finite().min(0).optional(),
});

export const inventoryMovementSchema = z.object({
  inventory_id: z.coerce.number().int().positive().optional(),
  type: z.enum(['masuk', 'keluar', 'IN', 'OUT', 'ADJUSTMENT']).optional(),
  movement_type: z.enum(['IN', 'OUT', 'ADJUSTMENT', 'masuk', 'keluar']).optional(),
  quantity: z.coerce.number().finite().positive('Jumlah mutasi harus lebih dari 0.'),
  note: z.string().trim().max(300).optional(),
  description: z.string().trim().max(300).optional(),
  allow_negative: z.boolean().optional().default(false),
  record_expense: z.boolean().optional().default(false),
  unit_price: z.coerce.number().finite().min(0).optional(),
  expense_date: z.string().trim().optional(),
});

export const settingsSchema = z.object({
  shop_name: z.string().trim().min(2).max(100).optional(),
  business_name: z.string().trim().min(2).max(100).optional(),
  logo_url: z.string().trim().optional(),
  business_logo: z.string().trim().optional(),
  address: z.string().trim().max(300).optional(),
  business_address: z.string().trim().max(300).optional(),
  whatsapp: z.string().trim().max(30).optional(),
  business_phone: z.string().trim().max(30).optional(),
  currency: z.string().trim().max(10).optional().default('IDR'),
  timezone: z.string().trim().max(60).optional().default('Asia/Jakarta'),
  receipt_header: z.string().trim().max(300).optional().default(''),
  receipt_footer: z.string().trim().max(500).optional().default(''),
  payment_methods: z.array(z.string().trim().min(1)).min(1).optional(),
  units: z.array(z.string().trim().min(1)).min(1).optional(),
});
