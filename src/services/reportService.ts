import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { expenses, inventory, payments, transactions } from '../db/schema.ts';
import { resolveDateRange, toCanonicalPaymentStatus } from '../utils/apiResponse.ts';
import { getJakartaDateString, shiftDateString } from '../utils/laundryLogic.ts';
import { serializeInventoryItem } from './inventoryService.ts';
import { serializeTransaction } from './transactionService.ts';

export async function getFinancialReport(params: {
  start_date?: string;
  end_date?: string;
  from?: string;
  to?: string;
  period?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  date?: string;
  month?: string;
  year?: string;
}) {
  try {
    const { startDate, endDate } = resolveDateRange(params);

    const [txRows, expRows, paymentRows] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            gte(transactions.transactionDay, startDate),
            lte(transactions.transactionDay, endDate)
          )
        )
        .orderBy(desc(transactions.transactionDate)),
      db
        .select()
        .from(expenses)
        .where(and(gte(expenses.expenseDate, startDate), lte(expenses.expenseDate, endDate)))
        .orderBy(desc(expenses.expenseDate)),
      db.select().from(payments),
    ]);

    // Filter payments by payment_date YYYY-MM-DD inside [startDate, endDate]
    const filteredPayments = paymentRows.filter((p) => {
      const day = p.paymentDate.slice(0, 10);
      return day >= startDate && day <= endDate;
    });

    let totalOmzet = 0;
    let totalPiutang = 0;
    let totalTxPaidSnapshot = 0;
    let lunasCount = 0;
    let dpCount = 0;
    let belumLunasCount = 0;

    for (const tx of txRows) {
      totalOmzet += Math.max(0, tx.grandTotal);
      totalPiutang += Math.max(0, tx.remainingAmount);
      totalTxPaidSnapshot += Math.max(0, tx.paidAmount);
      const st = toCanonicalPaymentStatus(tx.paymentStatus);
      if (st === 'PAID') lunasCount += 1;
      else if (st === 'PARTIAL') dpCount += 1;
      else belumLunasCount += 1;
    }

    // Pemasukan kas aktual = sum of payments actually received in period
    const totalPemasukanKas = filteredPayments.reduce((sum, p) => sum + Math.max(0, p.amount), 0);
    const totalPengeluaran = expRows.reduce((sum, e) => sum + Math.max(0, e.totalAmount), 0);
    const labaKotor = totalOmzet - totalPengeluaran;
    const labaBersih = totalPemasukanKas - totalPengeluaran;

    // Build daily/monthly chart points
    const dayMap = new Map<string, { income: number; expense: number; omzet: number }>();
    for (const tx of txRows) {
      const entry = dayMap.get(tx.transactionDay) ?? { income: 0, expense: 0, omzet: 0 };
      entry.omzet += tx.grandTotal;
      dayMap.set(tx.transactionDay, entry);
    }
    for (const p of filteredPayments) {
      const d = p.paymentDate.slice(0, 10);
      const entry = dayMap.get(d) ?? { income: 0, expense: 0, omzet: 0 };
      entry.income += p.amount;
      dayMap.set(d, entry);
    }
    for (const exp of expRows) {
      const d = exp.expenseDate.slice(0, 10);
      const entry = dayMap.get(d) ?? { income: 0, expense: 0, omzet: 0 };
      entry.expense += exp.totalAmount;
      dayMap.set(d, entry);
    }

    const sortedDays = Array.from(dayMap.keys()).sort();
    const chartSeries = sortedDays.map((day) => {
      const v = dayMap.get(day)!;
      return {
        date: day,
        label: day.slice(5),
        omzet: v.omzet,
        income: v.income,
        expense: v.expense,
        profit: v.income - v.expense,
      };
    });

    // Expense breakdown by category
    const categoryMap = new Map<string, number>();
    for (const exp of expRows) {
      categoryMap.set(
        exp.categoryNameSnapshot,
        (categoryMap.get(exp.categoryNameSnapshot) ?? 0) + exp.totalAmount
      );
    }

    return {
      period: {
        start_date: startDate,
        end_date: endDate,
        timezone: 'Asia/Jakarta',
        currency: 'IDR',
      },
      summary: {
        total_omzet: totalOmzet,
        total_pemasukan_kas: totalPemasukanKas,
        total_received_from_period_transactions: totalTxPaidSnapshot,
        total_pengeluaran: totalPengeluaran,
        total_transaksi: txRows.length,
        total_piutang: totalPiutang,
        laba_kotor: labaKotor,
        laba_bersih: labaBersih,
        breakdown_status_pembayaran: {
          paid_count: lunasCount,
          partial_count: dpCount,
          unpaid_count: belumLunasCount,
        },
      },
      income_chart: chartSeries.map((c) => ({ date: c.date, label: c.label, amount: c.income })),
      expense_chart: chartSeries.map((c) => ({ date: c.date, label: c.label, amount: c.expense })),
      chart: chartSeries,
      expense_by_category: Array.from(categoryMap.entries()).map(([category, total]) => ({
        category,
        total,
      })),
    };
  } catch (error) {
    console.error('getFinancialReport failed:', error);
    throw new Error('Gagal menyusun laporan keuangan.', { cause: error });
  }
}

export async function getDashboardSummary() {
  try {
    const today = getJakartaDateString();
    const chartStart = shiftDateString(today, -6);

    const [allTx, allExp, allPayments, invItems] = await Promise.all([
      db.select().from(transactions).orderBy(desc(transactions.transactionDate), desc(transactions.id)),
      db.select().from(expenses),
      db.select().from(payments),
      db.select().from(inventory),
    ]);

    const todayTx = allTx.filter((t) => t.transactionDay === today);
    const todayPayments = allPayments.filter((p) => p.paymentDate.slice(0, 10) === today);
    const todayExp = allExp.filter((e) => e.expenseDate.slice(0, 10) === today);

    const pemasukanHariIni = todayPayments.reduce((s, p) => s + Math.max(0, p.amount), 0);
    const pengeluaranHariIni = todayExp.reduce((s, e) => s + Math.max(0, e.totalAmount), 0);
    const keuntunganBersihHariIni = pemasukanHariIni - pengeluaranHariIni;

    const pesananDiproses = allTx.filter((t) =>
      ['Menunggu antrean', 'Sedang dicuci', 'Sedang dikeringkan', 'Sedang disetrika'].includes(
        t.orderStatus
      )
    ).length;

    const pesananSelesai = allTx.filter((t) =>
      ['Siap diambil', 'Sudah diambil'].includes(t.orderStatus)
    ).length;

    const pembayaranBelumLunas = allTx.filter(
      (t) => toCanonicalPaymentStatus(t.paymentStatus) !== 'PAID'
    ).length;

    const chart = [];
    for (let i = 6; i >= 0; i--) {
      const day = shiftDateString(today, -i);
      const dayIncome = allPayments
        .filter((p) => p.paymentDate.slice(0, 10) === day)
        .reduce((s, p) => s + Math.max(0, p.amount), 0);
      const dayExpense = allExp
        .filter((e) => e.expenseDate.slice(0, 10) === day)
        .reduce((s, e) => s + Math.max(0, e.totalAmount), 0);
      chart.push({
        date: day,
        label: day.slice(5),
        income: dayIncome,
        expense: dayExpense,
      });
    }

    const lowStock = invItems
      .filter((item) => item.stockQuantity <= item.minimumStock)
      .map(serializeInventoryItem);

    return {
      date: today,
      chart_from: chartStart,
      pemasukan_hari_ini: pemasukanHariIni,
      pengeluaran_hari_ini: pengeluaranHariIni,
      keuntungan_bersih_hari_ini: keuntunganBersihHariIni,
      jumlah_transaksi_hari_ini: todayTx.length,
      pesanan_sedang_diproses: pesananDiproses,
      pesanan_selesai: pesananSelesai,
      pembayaran_belum_lunas: pembayaranBelumLunas,
      grafik_keuangan: chart,
      transaksi_terbaru: allTx.slice(0, 6).map((t) => serializeTransaction(t)),
      stok_hampir_habis: lowStock,
    };
  } catch (error) {
    console.error('getDashboardSummary failed:', error);
    throw new Error('Gagal memuat ringkasan dashboard.', { cause: error });
  }
}
