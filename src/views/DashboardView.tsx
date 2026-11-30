import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Expense, InventoryItem, LaundryTransaction } from '../types';
import {
  formatIDR,
  formatJakartaDateDisplay,
  getJakartaDateString,
  isLowStock,
  shiftDateString,
} from '../utils/laundryLogic';
import { FinanceChart, type FinanceChartPoint } from '../components/FinanceChart';

interface DashboardViewProps {
  transactions: LaundryTransaction[];
  expenses: Expense[];
  inventory: InventoryItem[];
  onNavigate: (tab: string) => void;
  onOpenReceipt: (tx: LaundryTransaction) => void;
}

export function DashboardView({
  transactions,
  expenses,
  inventory,
  onNavigate,
  onOpenReceipt,
}: DashboardViewProps) {
  const [chartDays, setChartDays] = useState<7 | 14>(7);
  const today = getJakartaDateString();

  const stats = useMemo(() => {
    const todayTx = transactions.filter((t) => t.transaction_day === today);
    const todayExp = expenses.filter((e) => e.expense_date.slice(0, 10) === today);

    const incomeToday = todayTx.reduce((sum, t) => sum + t.paid_amount, 0);
    const expenseToday = todayExp.reduce((sum, e) => sum + e.total_cost, 0);
    const netProfitToday = incomeToday - expenseToday;

    const inProcessCount = transactions.filter((t) =>
      ['Menunggu antrean', 'Sedang dicuci', 'Sedang dikeringkan', 'Sedang disetrika'].includes(t.order_status)
    ).length;

    const completedCount = transactions.filter((t) =>
      ['Siap diambil', 'Sudah diambil'].includes(t.order_status)
    ).length;

    const unpaidCount = transactions.filter((t) => t.payment_status !== 'Lunas').length;

    return {
      incomeToday,
      expenseToday,
      netProfitToday,
      txTodayCount: todayTx.length,
      inProcessCount,
      completedCount,
      unpaidCount,
    };
  }, [transactions, expenses, today]);

  const chartData = useMemo<FinanceChartPoint[]>(() => {
    const points: FinanceChartPoint[] = [];
    for (let i = chartDays - 1; i >= 0; i--) {
      const day = shiftDateString(today, -i);
      const dayIncome = transactions
        .filter((t) => t.transaction_day === day)
        .reduce((s, t) => s + t.paid_amount, 0);
      const dayExpense = expenses
        .filter((e) => e.expense_date.slice(0, 10) === day)
        .reduce((s, e) => s + e.total_cost, 0);

      points.push({
        label: day.slice(5),
        income: dayIncome,
        expense: dayExpense,
      });
    }
    return points;
  }, [transactions, expenses, today, chartDays]);

  const lowStockItems = useMemo(() => inventory.filter(isLowStock), [inventory]);
  const recentTx = useMemo(() => transactions.slice(0, 6), [transactions]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pemasukan Hari Ini</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatIDR(stats.incomeToday)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Uang diterima · {formatJakartaDateDisplay(today)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pengeluaran Hari Ini</span>
            <TrendingDown className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatIDR(stats.expenseToday)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Biaya operasional tercatat</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Keuntungan Bersih Hari Ini</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              stats.netProfitToday >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatIDR(stats.netProfitToday)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Pemasukan diterima - Pengeluaran</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Transaksi Hari Ini</span>
            <Receipt className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stats.txTodayCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Nota masuk hari ini</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-900/40 hover:bg-slate-50/70"
        >
          <div>
            <span className="text-xs font-medium text-slate-500">Pesanan Sedang Diproses</span>
            <p className="mt-1 font-mono text-xl font-bold text-blue-900 tabular-nums">
              {stats.inProcessCount} pesanan
            </p>
          </div>
          <Clock className="h-5 w-5 text-blue-900" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-emerald-600/40 hover:bg-slate-50/70"
        >
          <div>
            <span className="text-xs font-medium text-slate-500">Pesanan Sudah Selesai</span>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
              {stats.completedCount} pesanan
            </p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-amber-600/40 hover:bg-slate-50/70"
        >
          <div>
            <span className="text-xs font-medium text-slate-500">Belum Lunas / Piutang</span>
            <p className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
              {stats.unpaidCount} transaksi
            </p>
          </div>
          <CreditCard className="h-5 w-5 text-amber-600" />
        </button>
      </div>

      {lowStockItems.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-amber-950">
                Peringatan Stok Perlengkapan Menipis ({lowStockItems.length} item)
              </h3>
              <p className="mt-0.5 text-xs text-amber-800">
                {lowStockItems
                  .map((i) => `${i.name} (sisa ${i.stock} ${i.unit})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap"
          >
            Kelola Stok
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Grafik Pemasukan & Pengeluaran
              </h3>
              <p className="text-xs text-slate-500">
                Arus kas harian zona waktu Asia/Jakarta
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setChartDays(7)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  chartDays === 7
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                7 Hari
              </button>
              <button
                type="button"
                onClick={() => setChartDays(14)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  chartDays === 14
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                14 Hari
              </button>
            </div>
          </div>
          <FinanceChart data={chartData} />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Aktivitas Transaksi Terbaru
              </h3>
              <p className="text-xs text-slate-500">6 nota transaksi terakhir</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
            >
              Lihat semua
            </button>
          </div>

          {recentTx.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center">
              <p className="text-sm text-slate-500">Belum ada transaksi tercatat.</p>
              <button
                type="button"
                onClick={() => onNavigate('cashier')}
                className="mt-3 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Buat Transaksi Pertama
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTx.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(tx)}
                        className="font-mono text-xs font-semibold text-blue-900 hover:underline"
                      >
                        {tx.invoice_number}
                      </button>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="truncate text-sm font-medium text-slate-900">
                        {tx.customer_name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {tx.service_name} ({tx.quantity} {tx.unit}) · {tx.order_status}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatIDR(tx.total_amount)}
                    </p>
                    <p
                      className={`text-xs font-medium ${
                        tx.payment_status === 'Lunas'
                          ? 'text-emerald-700'
                          : tx.payment_status === 'DP'
                          ? 'text-blue-800'
                          : 'text-amber-700'
                      }`}
                    >
                      {tx.payment_status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
