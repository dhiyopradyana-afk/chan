import { useMemo, useState } from 'react';
import { CreditCard, Printer, Search, Trash2 } from 'lucide-react';
import type { LaundryTransaction, OrderStatus, PaymentStatus, ShopSettings } from '../types';
import { apiFetch } from '../utils/api';
import { formatIDR, ORDER_STATUSES, PAYMENT_STATUSES } from '../utils/laundryLogic';
import { Modal } from '../components/Modal';

interface OrdersViewProps {
  transactions: LaundryTransaction[];
  settings: ShopSettings;
  onRefresh: () => void;
  onOpenReceipt: (tx: LaundryTransaction) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function OrdersView({
  transactions,
  settings,
  onRefresh,
  onOpenReceipt,
  onNotify,
}: OrdersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');

  const [payingTx, setPayingTx] = useState<LaundryTransaction | null>(null);
  const [nextPayStatus, setNextPayStatus] = useState<PaymentStatus>('Lunas');
  const [nextPayMethod, setNextPayMethod] = useState<string>(settings.payment_methods[0] ?? 'Tunai');
  const [nextPaidAmount, setNextPaidAmount] = useState<string>('0');
  const [savingPay, setSavingPay] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (statusFilter !== 'ALL' && t.order_status !== statusFilter) return false;
      if (paymentFilter !== 'ALL' && t.payment_status !== paymentFilter) return false;
      if (q) {
        return (
          t.invoice_number.toLowerCase().includes(q) ||
          t.customer_name.toLowerCase().includes(q) ||
          t.customer_whatsapp.toLowerCase().includes(q) ||
          t.service_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transactions, search, statusFilter, paymentFilter]);

  async function handleStatusChange(tx: LaundryTransaction, newStatus: OrderStatus) {
    try {
      await apiFetch(`/api/transactions/${tx.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ order_status: newStatus }),
      });
      onNotify(`Status ${tx.invoice_number} diperbarui: ${newStatus}`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status.', 'error');
    }
  }

  function openPaymentModal(tx: LaundryTransaction) {
    setPayingTx(tx);
    setNextPayStatus('Lunas');
    setNextPayMethod(tx.payment_method || settings.payment_methods[0] || 'Tunai');
    setNextPaidAmount(String(tx.total_amount));
  }

  async function handleSavePayment() {
    if (!payingTx) return;
    setSavingPay(true);
    try {
      await apiFetch(`/api/transactions/${payingTx.id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({
          payment_status: nextPayStatus,
          payment_method: nextPayMethod,
          paid_amount: nextPayStatus === 'DP' ? Number(nextPaidAmount) : undefined,
        }),
      });
      onNotify(`Pembayaran ${payingTx.invoice_number} berhasil diperbarui.`, 'success');
      setPayingTx(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui pembayaran.', 'error');
    } finally {
      setSavingPay(false);
    }
  }

  async function handleDelete(tx: LaundryTransaction) {
    try {
      await apiFetch(`/api/transactions/${tx.id}`, { method: 'DELETE' });
      onNotify(`Transaksi ${tx.invoice_number} dihapus.`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus transaksi.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. nota, nama pelanggan, WhatsApp, layanan..."
            aria-label="Cari transaksi"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter status pengerjaan"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-900"
          >
            <option value="ALL">Semua Status Cucian</option>
            {ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter status pembayaran"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-900"
          >
            <option value="ALL">Semua Status Bayar</option>
            {PAYMENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Tidak ada pesanan yang cocok dengan filter saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">No. Nota & Tanggal</th>
                  <th className="px-4 py-3">Pelanggan</th>
                  <th className="px-4 py-3">Layanan</th>
                  <th className="px-4 py-3 text-right">Total & Bayar</th>
                  <th className="px-4 py-3">Status Cucian</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-top">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(tx)}
                        className="font-mono text-xs font-bold text-blue-900 hover:underline"
                      >
                        {tx.invoice_number}
                      </button>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {tx.transaction_date}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-slate-900">{tx.customer_name}</div>
                      <div className="font-mono text-xs text-slate-500">{tx.customer_whatsapp}</div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="text-slate-900">{tx.service_name}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {tx.quantity} {tx.unit} · {tx.payment_method}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      <div className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatIDR(tx.total_amount)}
                      </div>
                      <div
                        className={`text-xs font-semibold ${
                          tx.payment_status === 'Lunas'
                            ? 'text-emerald-700'
                            : tx.payment_status === 'DP'
                            ? 'text-blue-800'
                            : 'text-amber-700'
                        }`}
                      >
                        {tx.payment_status}
                        {tx.remaining_amount > 0 && (
                          <span className="font-mono"> · Sisa {formatIDR(tx.remaining_amount)}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <select
                        aria-label={`Ubah status cucian ${tx.invoice_number}`}
                        value={tx.order_status}
                        onChange={(e) => handleStatusChange(tx, e.target.value as OrderStatus)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-900"
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          aria-label={`Lihat dan cetak nota ${tx.invoice_number}`}
                          title="Nota / Cetak / PDF / WhatsApp"
                          className="rounded-lg border border-slate-200 p-2 text-slate-700 transition-colors hover:bg-slate-100"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        {tx.payment_status !== 'Lunas' && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(tx)}
                            aria-label={`Lunasi pembayaran ${tx.invoice_number}`}
                            title="Update Pembayaran"
                            className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-emerald-700 transition-colors hover:bg-emerald-100"
                          >
                            <CreditCard className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(tx)}
                          aria-label={`Hapus transaksi ${tx.invoice_number}`}
                          title="Hapus Transaksi"
                          className="rounded-lg border border-slate-200 p-2 text-red-600 transition-colors hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(payingTx)}
        onClose={() => setPayingTx(null)}
        title="Perbarui Status Pembayaran"
        subtitle={payingTx ? `${payingTx.invoice_number} · ${payingTx.customer_name}` : ''}
      >
        {payingTx && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Total Tagihan</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatIDR(payingTx.total_amount)}
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-slate-500">Sudah Dibayar</span>
                <span className="font-mono font-semibold text-emerald-700">
                  {formatIDR(payingTx.paid_amount)}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="pay-status-sel" className="block text-xs font-semibold text-slate-700">
                Status Pembayaran
              </label>
              <select
                id="pay-status-sel"
                value={nextPayStatus}
                onChange={(e) => setNextPayStatus(e.target.value as PaymentStatus)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                {PAYMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pay-method-sel" className="block text-xs font-semibold text-slate-700">
                Metode Pembayaran
              </label>
              <select
                id="pay-method-sel"
                value={nextPayMethod}
                onChange={(e) => setNextPayMethod(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                {settings.payment_methods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {nextPayStatus === 'DP' && (
              <div>
                <label htmlFor="pay-dp-amt" className="block text-xs font-semibold text-slate-700">
                  Total Nominal DP Terbayar (Rp)
                </label>
                <input
                  id="pay-dp-amt"
                  type="number"
                  min="0"
                  max={payingTx.total_amount}
                  value={nextPaidAmount}
                  onChange={(e) => setNextPaidAmount(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingTx(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingPay}
                onClick={handleSavePayment}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingPay ? 'Menyimpan...' : 'Simpan Pembayaran'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
