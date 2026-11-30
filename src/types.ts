export type OrderStatus =
  | 'Menunggu antrean'
  | 'Sedang dicuci'
  | 'Sedang dikeringkan'
  | 'Sedang disetrika'
  | 'Siap diambil'
  | 'Sudah diambil';

export type PaymentStatus = 'Lunas' | 'Belum Lunas' | 'DP';

export interface UserAccount {
  id: number;
  uid?: string | null;
  username: string;
  name?: string;
  full_name: string;
  email?: string | null;
  role: 'owner' | 'admin' | 'kasir';
  created_at: string;
}

export interface ShopSettings {
  id: number;
  shop_name: string;
  logo_url: string;
  address: string;
  whatsapp: string;
  receipt_header: string;
  receipt_footer: string;
  payment_methods: string[];
  units: string[];
  updated_at: string;
}

export interface ServiceItem {
  id: number;
  name: string;
  service_name?: string;
  description?: string;
  price: number;
  unit: string;
  estimated_duration: string;
  is_active: number;
  created_at: string;
}

export interface Customer {
  id: number;
  name: string;
  phone?: string;
  whatsapp: string;
  address: string;
  notes: string;
  created_at: string;
  total_transactions?: number;
  total_spend?: number;
  total_unpaid?: number;
}

export interface LaundryTransaction {
  id: number;
  invoice_number: string;
  transaction_date: string;
  transaction_day: string;
  customer_id: number | null;
  customer_name: string;
  customer_whatsapp: string;
  service_id: number | null;
  service_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  subtotal: number;
  discount: number;
  extra_fee: number;
  total_amount: number;
  payment_method: string;
  payment_status: PaymentStatus;
  paid_amount: number;
  remaining_amount: number;
  order_status: OrderStatus;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  category_name?: string;
  description?: string;
  is_default: number;
  created_at: string;
}

export interface Expense {
  id: number;
  item_name: string;
  category_id: number | null;
  category_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  total_cost: number;
  expense_date: string;
  notes: string;
  proof_image: string;
  created_by: string;
  created_at: string;
}

export interface InventoryItem {
  id: number;
  name: string;
  category: string;
  stock: number;
  unit: string;
  min_stock: number;
  unit_cost: number;
  updated_at: string;
  created_at: string;
}

export interface InventoryLog {
  id: number;
  item_id: number;
  item_name: string;
  type: 'masuk' | 'keluar';
  quantity: number;
  note: string;
  created_by: string;
  created_at: string;
}

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  message: string;
  reference_type: string;
  reference_id: number | null;
  is_read: boolean;
  created_at: string;
}
