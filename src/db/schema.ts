import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// A. Users (Owner, Admin, Kasir; supports Firebase UID + email/username & bcrypt)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(), // Firebase Auth UID (nullable for local email/username accounts)
  username: text('username').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('kasir'), // 'owner' | 'admin' | 'kasir'
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Refresh tokens for JWT rotation & revocation
export const refreshTokens = pgTable('refresh_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// B. Customers
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  address: text('address').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// C. Services
export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  serviceName: text('service_name').notNull(),
  description: text('description').notNull().default(''),
  price: integer('price').notNull().default(0),
  unit: text('unit').notNull().default('kg'),
  estimatedDuration: text('estimated_duration').notNull().default('24 jam'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// D. Transactions
export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  customerNameSnapshot: text('customer_name').notNull(),
  customerPhoneSnapshot: text('customer_whatsapp').notNull(),
  serviceId: integer('service_id').references(() => services.id, { onDelete: 'set null' }),
  serviceNameSummary: text('service_name').notNull(),
  quantity: doublePrecision('quantity').notNull().default(1),
  unit: text('unit').notNull().default('kg'),
  unitPrice: integer('unit_price').notNull().default(0),
  transactionDate: text('transaction_date').notNull(), // YYYY-MM-DD HH:mm:ss Asia/Jakarta
  transactionDay: text('transaction_day').notNull(), // YYYY-MM-DD Asia/Jakarta
  subtotal: integer('subtotal').notNull().default(0),
  discount: integer('discount').notNull().default(0),
  additionalFee: integer('additional_fee').notNull().default(0),
  grandTotal: integer('grand_total').notNull().default(0),
  paidAmount: integer('paid_amount').notNull().default(0),
  remainingAmount: integer('remaining_amount').notNull().default(0),
  paymentStatus: text('payment_status').notNull().default('UNPAID'), // 'UNPAID' | 'PARTIAL' | 'PAID'
  paymentMethod: text('payment_method').notNull().default('Tunai'),
  orderStatus: text('order_status').notNull().default('Menunggu antrean'),
  notes: text('notes').notNull().default(''),
  createdByName: text('created_by').notNull().default('Kasir'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// E. Transaction Details (supports multiple services per transaction + snapshot pricing)
export const transactionDetails = pgTable('transaction_details', {
  id: serial('id').primaryKey(),
  transactionId: integer('transaction_id')
    .references(() => transactions.id, { onDelete: 'cascade' })
    .notNull(),
  serviceId: integer('service_id').references(() => services.id, { onDelete: 'set null' }),
  serviceNameSnapshot: text('service_name_snapshot').notNull(),
  quantity: doublePrecision('quantity').notNull(),
  unit: text('unit').notNull(),
  unitPrice: integer('unit_price').notNull(),
  subtotal: integer('subtotal').notNull(),
});

// F. Expense Categories
export const expenseCategories = pgTable('expense_categories', {
  id: serial('id').primaryKey(),
  categoryName: text('category_name').notNull().unique(),
  description: text('description').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// G. Expenses
export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id').references(() => expenseCategories.id, {
    onDelete: 'set null',
  }),
  categoryNameSnapshot: text('category_name').notNull(),
  itemName: text('item_name').notNull(),
  quantity: doublePrecision('quantity').notNull(),
  unit: text('unit').notNull(),
  unitPrice: integer('unit_price').notNull(),
  totalAmount: integer('total_amount').notNull(),
  expenseDate: text('expense_date').notNull(), // YYYY-MM-DD Asia/Jakarta
  description: text('description').notNull().default(''),
  receiptImage: text('receipt_image').notNull().default(''),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdByName: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// H. Inventory
export const inventory = pgTable('inventory', {
  id: serial('id').primaryKey(),
  itemName: text('item_name').notNull(),
  categoryId: integer('category_id').references(() => expenseCategories.id, {
    onDelete: 'set null',
  }),
  categoryName: text('category').notNull().default('Lain-lain'),
  stockQuantity: doublePrecision('stock_quantity').notNull().default(0),
  unit: text('unit').notNull().default('pcs'),
  minimumStock: doublePrecision('minimum_stock').notNull().default(0),
  purchasePrice: integer('purchase_price').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// I. Inventory Movements
export const inventoryMovements = pgTable('inventory_movements', {
  id: serial('id').primaryKey(),
  inventoryId: integer('inventory_id')
    .references(() => inventory.id, { onDelete: 'cascade' })
    .notNull(),
  itemNameSnapshot: text('item_name').notNull(),
  movementType: text('movement_type').notNull(), // 'IN' | 'OUT' | 'ADJUSTMENT'
  quantity: doublePrecision('quantity').notNull(),
  referenceType: text('reference_type').notNull().default('MANUAL'), // 'MANUAL' | 'EXPENSE' | 'INITIAL'
  referenceId: integer('reference_id'),
  description: text('description').notNull().default(''),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdByName: text('created_by').notNull().default('Admin'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// J. Payments
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  transactionId: integer('transaction_id')
    .references(() => transactions.id, { onDelete: 'cascade' })
    .notNull(),
  amount: integer('amount').notNull(),
  paymentMethod: text('payment_method').notNull(),
  paymentDate: text('payment_date').notNull(), // YYYY-MM-DD HH:mm:ss Asia/Jakarta
  referenceNumber: text('reference_number').notNull().default(''),
  notes: text('notes').notNull().default(''),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// K. Settings
export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  businessName: text('business_name').notNull().default('Elsir Laundry'),
  businessLogo: text('business_logo')
    .notNull()
    .default('/src/assets/images/laundry_brand_emblem_1796027952370.jpg'),
  businessAddress: text('business_address').notNull().default(''),
  businessPhone: text('business_phone').notNull().default('081280009000'),
  currency: text('currency').notNull().default('IDR'),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  receiptHeader: text('receipt_header').notNull().default('Layanan Laundry Cepat, Bersih & Wangi'),
  receiptFooter: text('receipt_footer')
    .notNull()
    .default('Terima kasih telah mempercayakan cucian Anda kepada kami.'),
  paymentMethodsJson: text('payment_methods_json')
    .notNull()
    .default('["Tunai","Transfer","QRIS"]'),
  unitsJson: text('units_json').notNull().default('["kg","pcs","pasang","meter"]'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// L. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(), // 'ORDER_READY' | 'ORDER_OVERDUE' | 'LOW_STOCK' | 'UNPAID_ORDER' | 'PAYMENT_RECORDED'
  title: text('title').notNull(),
  message: text('message').notNull(),
  referenceType: text('reference_type').notNull().default(''),
  referenceId: integer('reference_id'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// M. Audit Logs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  userName: text('user_name').notNull().default('System'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: integer('entity_id'),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ---------- DRIZZLE RELATIONS ----------

export const usersRelations = relations(users, ({ many }) => ({
  transactions: many(transactions),
  expenses: many(expenses),
  inventoryMovements: many(inventoryMovements),
  payments: many(payments),
  refreshTokens: many(refreshTokens),
  auditLogs: many(auditLogs),
}));

export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  user: one(users, {
    fields: [refreshTokens.userId],
    references: [users.id],
  }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
  transactions: many(transactions),
}));

export const servicesRelations = relations(services, ({ many }) => ({
  transactions: many(transactions),
  transactionDetails: many(transactionDetails),
}));

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  customer: one(customers, {
    fields: [transactions.customerId],
    references: [customers.id],
  }),
  user: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
  service: one(services, {
    fields: [transactions.serviceId],
    references: [services.id],
  }),
  details: many(transactionDetails),
  payments: many(payments),
}));

export const transactionDetailsRelations = relations(transactionDetails, ({ one }) => ({
  transaction: one(transactions, {
    fields: [transactionDetails.transactionId],
    references: [transactions.id],
  }),
  service: one(services, {
    fields: [transactionDetails.serviceId],
    references: [services.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  transaction: one(transactions, {
    fields: [payments.transactionId],
    references: [transactions.id],
  }),
  user: one(users, {
    fields: [payments.userId],
    references: [users.id],
  }),
}));

export const expenseCategoriesRelations = relations(expenseCategories, ({ many }) => ({
  expenses: many(expenses),
  inventoryItems: many(inventory),
}));

export const expensesRelations = relations(expenses, ({ one }) => ({
  category: one(expenseCategories, {
    fields: [expenses.categoryId],
    references: [expenseCategories.id],
  }),
  user: one(users, {
    fields: [expenses.userId],
    references: [users.id],
  }),
}));

export const inventoryRelations = relations(inventory, ({ one, many }) => ({
  category: one(expenseCategories, {
    fields: [inventory.categoryId],
    references: [expenseCategories.id],
  }),
  movements: many(inventoryMovements),
}));

export const inventoryMovementsRelations = relations(inventoryMovements, ({ one }) => ({
  item: one(inventory, {
    fields: [inventoryMovements.inventoryId],
    references: [inventory.id],
  }),
  user: one(users, {
    fields: [inventoryMovements.userId],
    references: [users.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
}));
