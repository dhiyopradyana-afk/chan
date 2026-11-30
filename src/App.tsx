/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Settings as SettingsIcon,
  ShoppingBag,
  Tag,
  Users,
  X,
} from 'lucide-react';
import type {
  Customer,
  Expense,
  ExpenseCategory,
  InventoryItem,
  InventoryLog,
  LaundryTransaction,
  ServiceItem,
  ShopSettings,
  UserAccount,
} from './types';
import { apiFetch, setAccessToken } from './utils/api';
import { isLowStock } from './utils/laundryLogic';
import { AuthScreen } from './components/AuthScreen';
import { ReceiptModal } from './components/ReceiptModal';
import { DashboardView } from './views/DashboardView';
import { CashierView } from './views/CashierView';
import { OrdersView } from './views/OrdersView';
import { ServicesView } from './views/ServicesView';
import { ExpensesView } from './views/ExpensesView';
import { InventoryView } from './views/InventoryView';
import { CustomersView } from './views/CustomersView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';

type TabKey =
  | 'dashboard'
  | 'cashier'
  | 'orders'
  | 'services'
  | 'expenses'
  | 'inventory'
  | 'customers'
  | 'reports'
  | 'settings';

interface AuthStatusResponse {
  needsSetup: boolean;
  hasExistingAdmin: boolean;
  authenticated: boolean;
  user: UserAccount | null;
  shopPreview: {
    shop_name: string;
    logo_url: string;
    whatsapp: string;
  };
}

const NAV_ITEMS: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'cashier', label: 'Kasir / Transaksi', icon: ShoppingBag },
  { key: 'orders', label: 'Status Pesanan', icon: ClipboardList },
  { key: 'services', label: 'Harga Layanan', icon: Tag },
  { key: 'expenses', label: 'Pengeluaran', icon: Receipt },
  { key: 'inventory', label: 'Stok Barang', icon: Boxes },
  { key: 'customers', label: 'Pelanggan', icon: Users },
  { key: 'reports', label: 'Laporan Keuangan', icon: BarChart3 },
  { key: 'settings', label: 'Pengaturan', icon: SettingsIcon },
];

const PAGE_TITLES: Record<TabKey, string> = {
  dashboard: 'Dashboard Utama',
  cashier: 'Kasir & Pencatatan Transaksi',
  orders: 'Status Pesanan & Riwayat',
  services: 'Pengaturan Harga Layanan',
  expenses: 'Manajemen Pengeluaran Operasional',
  inventory: 'Manajemen Stok Barang',
  customers: 'Database Pelanggan',
  reports: 'Laporan Keuangan',
  settings: 'Pengaturan Aplikasi',
};

const DEFAULT_SETTINGS: ShopSettings = {
  id: 1,
  shop_name: 'Elsir Laundry',
  logo_url: '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
  address: '',
  whatsapp: '081280009000',
  receipt_header: '',
  receipt_footer: '',
  payment_methods: ['Tunai', 'Transfer', 'QRIS'],
  units: ['kg', 'pcs', 'pasang', 'meter'],
  updated_at: '',
};

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [hasExistingAdmin, setHasExistingAdmin] = useState(false);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [shopPreview, setShopPreview] = useState({
    shop_name: 'Elsir Laundry',
    logo_url: '/src/assets/images/laundry_brand_emblem_1796027952370.jpg',
    whatsapp: '081280009000',
  });

  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dataLoading, setDataLoading] = useState(false);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<LaundryTransaction[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);

  const [receiptTx, setReceiptTx] = useState<LaundryTransaction | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const loadWorkspaceData = useCallback(async (role?: UserAccount['role']) => {
    setDataLoading(true);
    try {
      const canReadExpenses = role === 'owner' || role === 'admin';
      const [s, svc, cust, tx, cats, exp, inv] = await Promise.all([
        apiFetch<ShopSettings>('/api/settings'),
        apiFetch<ServiceItem[]>('/api/services'),
        apiFetch<Customer[]>('/api/customers'),
        apiFetch<LaundryTransaction[]>('/api/transactions'),
        apiFetch<ExpenseCategory[]>('/api/expense-categories'),
        canReadExpenses
          ? apiFetch<Expense[]>('/api/expenses').catch(() => [])
          : Promise.resolve([] as Expense[]),
        apiFetch<{ items: InventoryItem[]; logs: InventoryLog[] }>('/api/inventory'),
      ]);
      setSettings(s);
      setServices(svc);
      setCustomers(cust);
      setTransactions(tx);
      setExpenseCategories(cats);
      setExpenses(exp);
      setInventoryItems(inv.items);
      setInventoryLogs(inv.logs);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Sesi login')) {
        setUser(null);
      } else {
        notify('Gagal memuat data operasional.', 'error');
      }
    } finally {
      setDataLoading(false);
    }
  }, [notify]);

  const checkAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const status = await apiFetch<AuthStatusResponse>('/api/auth/status');
      setNeedsSetup(status.needsSetup);
      setHasExistingAdmin(status.hasExistingAdmin);
      setShopPreview(status.shopPreview);
      setUser(status.user);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (user) {
      loadWorkspaceData(user.role);
    }
  }, [user, loadWorkspaceData]);

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAccessToken(null);
    setUser(null);
    setActiveTab('dashboard');
    checkAuth();
  }

  function handleNavigate(tab: string) {
    setActiveTab(tab as TabKey);
    setMobileMenuOpen(false);
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Memuat sistem kasir laundry...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        needsSetup={needsSetup}
        hasExistingAdmin={hasExistingAdmin}
        shopName={shopPreview.shop_name}
        logoUrl={shopPreview.logo_url}
        onAuthenticated={(loggedUser) => {
          setNeedsSetup(false);
          if (loggedUser.role === 'admin' || loggedUser.role === 'owner') {
            setHasExistingAdmin(true);
          }
          setUser(loggedUser);
        }}
      />
    );
  }

  const lowStockCount = inventoryItems.filter(isLowStock).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[268px] shrink-0 flex-col bg-slate-950 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={settings.logo_url}
              alt={settings.shop_name}
              referrerPolicy="no-referrer"
              className="h-9 w-9 shrink-0 rounded-lg border border-slate-700 bg-white object-cover"
            />
            <span className="font-display text-xs font-bold leading-snug tracking-tight text-white">
              {settings.shop_name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup navigasi"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Menu utama" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleNavigate(key)}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                  {label}
                </span>
                {key === 'inventory' && lowStockCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-400">
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user.full_name}</p>
              <p className="truncate text-xs text-slate-400">
                @{user.username} · {user.role === 'owner' ? 'Owner' : user.role === 'admin' ? 'Admin' : 'Kasir'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar dari sistem"
              title="Keluar"
              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base font-bold text-slate-900 sm:text-lg">
                {PAGE_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden text-xs text-slate-500 sm:inline whitespace-nowrap">
              {user.full_name}
            </span>
            {activeTab !== 'cashier' && (
              <button
                type="button"
                onClick={() => handleNavigate('cashier')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 sm:px-3.5"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Transaksi Baru</span>
                <span className="sm:hidden">Kasir</span>
              </button>
            )}
          </div>
        </header>

        {toast && (
          <div className="px-4 pt-4 sm:px-6">
            <div
              role="status"
              className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs font-semibold ${
                toast.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Tutup notifikasi"
                className="ml-4 text-current opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6">
          {dataLoading && transactions.length === 0 && services.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5" />
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  transactions={transactions}
                  expenses={expenses}
                  inventory={inventoryItems}
                  onNavigate={handleNavigate}
                  onOpenReceipt={(tx) => setReceiptTx(tx)}
                />
              )}

              {activeTab === 'cashier' && (
                <CashierView
                  services={services}
                  customers={customers}
                  settings={settings}
                  onTransactionCreated={(created) => {
                    loadWorkspaceData(user.role);
                    setReceiptTx(created);
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'orders' && (
                <OrdersView
                  transactions={transactions}
                  settings={settings}
                  onRefresh={() => loadWorkspaceData(user.role)}
                  onOpenReceipt={(tx) => setReceiptTx(tx)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'services' && (
                <ServicesView
                  services={services}
                  settings={settings}
                  onRefresh={() => loadWorkspaceData(user.role)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'expenses' && (
                <ExpensesView
                  expenses={expenses}
                  categories={expenseCategories}
                  settings={settings}
                  onRefresh={() => loadWorkspaceData(user.role)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryView
                  items={inventoryItems}
                  logs={inventoryLogs}
                  settings={settings}
                  onRefresh={() => loadWorkspaceData(user.role)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersView
                  customers={customers}
                  onRefresh={() => loadWorkspaceData(user.role)}
                  onOpenReceipt={(tx) => setReceiptTx(tx)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView
                  transactions={transactions}
                  expenses={expenses}
                  settings={settings}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  currentUser={user}
                  onSettingsUpdated={(next) => setSettings(next)}
                  onUserUpdated={(next) => setUser(next)}
                  onNavigate={handleNavigate}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ReceiptModal
        transaction={receiptTx}
        shop={settings}
        onClose={() => setReceiptTx(null)}
      />
    </div>
  );
}
