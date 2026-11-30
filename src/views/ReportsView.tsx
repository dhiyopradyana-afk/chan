import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import type { Expense, LaundryTransaction, ShopSettings } from '../types';
import { exportFinancialExcel, exportFinancialPdf } from '../utils/exportUtils';
import {
  calculateFinancialSummary,
  formatIDR,
  getJakartaDateString,
  shiftDateString,
} from '../utils/laundryLogic';
import { FinanceChart, type FinanceChartPoint } from '../components/FinanceChart';

interface ReportsViewProps {
  transactions: LaundryTransaction[];
  expenses: Expense[];
  settings: ShopSettings;
}

type PeriodMode = 'tanggal' | 'mingguan' | 'bulanan' | 'tahunan';

export function ReportsView({ transactions, expenses, settings }: ReportsViewProps) {
  const today = getJakartaDateString();
  const [periodMode, setPeriodMode] = useState<PeriodMode>('bulanan');
  const [dateFrom, setDateFrom] = useState(shiftDateString(today, -29));
  const [dateTo, setDateTo] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(today.slice(0, 4));

  const { filteredTx, filteredExp, periodLabel, chartData } = useMemo(() => {
    let start = dateFrom;
    let end = dateTo;
    let label = `${dateFrom} s/d ${dateTo}`;

    if (periodMode === 'mingguan') {
      start = shiftDateString(today, -6);
      end = today;
      label = `7 Hari Terakhir (${start} s/d ${end})`;
    } else if (periodMode === 'bulanan') {
      start = `${selectedMonth}-01`;
      end = `${selectedMonth}-31`;
      label = `Bulan ${selectedMonth}`;
    } else if (periodMode === 'tahunan') {
      start = `${selectedYear}-01-01`;
      end = `${selectedYear}-12-31`;
      label = `Tahun ${selectedYear}`;
    }

    const tx = transactions.filter((t) => t.transaction_day >= start && t.transaction_day <= end);
    const exp = expenses.filter((e) => {
      const d = e.expense_date.slice(0, 10);
      return d >= start && d <= end;
    });

    const points: FinanceChartPoint[] = [];
    if (periodMode === 'tahunan') {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      for (let m = 1; m <= 12; m++) {
        const prefix = `${selectedYear}-${String(m).padStart(2, '0')}`;
        const inc = tx
          .filter((t) => t.transaction_day.startsWith(prefix))
          .reduce((s, t) => s + t.paid_amount, 0);
        const out = exp
          .filter((e) => e.expense_date.startsWith(prefix))
          .reduce((s, e) => s + e.total_cost, 0);
        points.push({ label: months[m - 1], income: inc, expense: out });
      }
    } else {
      const daysSet = new Set<string>();
      for (const t of tx) daysSet.add(t.transaction_day);
      for (const e of exp) daysSet.add(e.expense_date.slice(0, 10));
      const sortedDays = Array.from(daysSet).sort();
      for (const d of sortedDays.slice(-14)) {
        const inc = tx.filter((t) => t.transaction_day === d).reduce((s, t) => s + t.paid_amount, 0);
        const out = exp
          .filter((e) => e.expense_date.slice(0, 10) === d)
          .reduce((s, e) => s + e.total_cost, 0);
        points.push({ label: d.slice(5), income: inc, expense: out });
      }
    }

    return { filteredTx: tx, filteredExp: exp, periodLabel: label, chartData: points };
  }, [transactions, expenses, periodMode, dateFrom, dateTo, selectedMonth, selectedYear, today]);

  const summary = useMemo(
    () => calculateFinancialSummary(filteredTx, filteredExp),
    [filteredTx, filteredExp]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['tanggal', 'Tanggal'],
                ['mingguan', 'Mingguan'],
                ['bulanan', 'Bulanan'],
                ['tahunan', 'Tahunan'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPeriodMode(mode)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  periodMode === mode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {periodMode === 'tanggal' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Tanggal mulai laporan"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
              />
              <span className="text-xs text-slate-400">s/d</span>
              <input
                type="date"
                aria-label="Tanggal akhir laporan"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
              />
            </div>
          )}

          {periodMode === 'bulanan' && (
            <input
              type="month"
              aria-label="Pilih bulan laporan"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
            />
          )}

          {periodMode === 'tahunan' && (
            <input
              type="number"
              aria-label="Pilih tahun laporan"
              min="2020"
              max="2099"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-800"
            />
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportFinancialExcel({
                shopName: settings.shop_name,
                periodLabel,
                summary,
                transactions: filteredTx,
                expenses: filteredExp,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportFinancialPdf({
                shopName: settings.shop_name,
                periodLabel,
                summary,
                transactions: filteredTx,
                expenses: filteredExp,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <FileText className="h-4 w-4" />
            Ekspor PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Total Omzet (Nilai Tagihan)</span>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatIDR(summary.totalOmzet)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Dari {summary.transactionCount} transaksi · Termasuk piutang
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Total Pemasukan Diterima</span>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {formatIDR(summary.totalReceived)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Uang tunai/transfer/QRIS aktual masuk (Lunas + DP)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Total Piutang Pelanggan</span>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {formatIDR(summary.totalPiutang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Belum dihitung ke kas masuk maupun laba bersih
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Total Pengeluaran Operasional</span>
          <p className="mt-1.5 font-mono text-2xl font-bold text-blue-900 tabular-nums">
            {formatIDR(summary.totalExpenses)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {filteredExp.length} catatan pengeluaran pada periode ini
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Laba Kotor (Omzet - Pengeluaran)</span>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatIDR(summary.labaKotor)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Berdasarkan nilai omzet tagihan</p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
          <span className="text-xs font-semibold text-emerald-900">
            Laba Bersih (Pemasukan Diterima - Pengeluaran)
          </span>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              summary.labaBersih >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatIDR(summary.labaBersih)}
          </p>
          <p className="mt-1 text-xs text-emerald-800">
            Arus kas bersih riil tanpa piutang
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-7">
          <h3 className="font-display text-base font-bold text-slate-900">
            Grafik Pemasukan Diterima vs Pengeluaran
          </h3>
          <p className="mb-4 text-xs text-slate-500">Periode: {periodLabel}</p>
          <FinanceChart data={chartData} />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-5">
          <h3 className="font-display text-base font-bold text-slate-900">
            Pemisahan Status Pembayaran
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            Memastikan piutang tidak tercampur dengan uang diterima
          </p>

          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-900">Lunas ({summary.lunasCount} nota)</span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {formatIDR(summary.lunasTotal)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-emerald-800">100% masuk kas diterima</p>
            </div>

            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-blue-950">DP ({summary.dpCount} nota)</span>
                <span className="font-mono font-bold text-blue-900 tabular-nums">
                  {formatIDR(summary.dpReceivedTotal)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-blue-900">
                Uang muka diterima · Sisa piutang DP: {formatIDR(summary.dpRemainingTotal)}
              </p>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-amber-950">
                  Belum Lunas ({summary.belumLunasCount} nota)
                </span>
                <span className="font-mono font-bold text-amber-700 tabular-nums">
                  {formatIDR(summary.belumLunasTotal)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-amber-900">
                Seluruhnya dicatat sebagai piutang (Rp0 di kas masuk)
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
