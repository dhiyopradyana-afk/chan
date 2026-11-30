import { useMemo, useState, type FormEvent } from 'react';
import { Edit2, History, MessageCircle, Plus, Search, Trash2 } from 'lucide-react';
import type { Customer, LaundryTransaction } from '../types';
import { apiFetch } from '../utils/api';
import {
  buildWhatsAppShareUrl,
  formatIDR,
  isValidWhatsAppNumber,
} from '../utils/laundryLogic';
import { Modal } from '../components/Modal';

interface CustomersViewProps {
  customers: Customer[];
  onRefresh: () => void;
  onOpenReceipt: (tx: LaundryTransaction) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function CustomersView({
  customers,
  onRefresh,
  onOpenReceipt,
  onNotify,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);

  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyRows, setHistoryRows] = useState<LaundryTransaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.whatsapp.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customers, search]);

  function openCreate() {
    setEditing(null);
    setName('');
    setWhatsapp('');
    setAddress('');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setName(c.name);
    setWhatsapp(c.whatsapp);
    setAddress(c.address);
    setNotes(c.notes);
    setModalOpen(true);
  }

  async function openHistory(c: Customer) {
    setHistoryCustomer(c);
    setLoadingHistory(true);
    try {
      const rows = await apiFetch<LaundryTransaction[]>(`/api/customers/${c.id}/transactions`);
      setHistoryRows(rows);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat riwayat pelanggan.', 'error');
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      onNotify('Nama pelanggan minimal 2 karakter.', 'error');
      return;
    }
    if (!isValidWhatsAppNumber(whatsapp)) {
      onNotify('Nomor WhatsApp tidak valid (minimal 9 digit angka).', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        whatsapp: whatsapp.trim(),
        address: address.trim(),
        notes: notes.trim(),
      };
      if (editing) {
        await apiFetch(`/api/customers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify(`Data pelanggan "${payload.name}" diperbarui.`, 'success');
      } else {
        await apiFetch('/api/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Pelanggan "${payload.name}" ditambahkan.`, 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data pelanggan.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: Customer) {
    try {
      await apiFetch(`/api/customers/${c.id}`, { method: 'DELETE' });
      onNotify(`Pelanggan "${c.name}" dihapus.`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus pelanggan.', 'error');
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
            placeholder="Cari nama pelanggan, WhatsApp, atau alamat..."
            aria-label="Cari pelanggan"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-900"
          />
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Pelanggan Baru
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada data pelanggan yang ditemukan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Pelanggan</th>
                  <th className="px-4 py-3">Alamat & Catatan Khusus</th>
                  <th className="px-4 py-3 text-right">Total Transaksi</th>
                  <th className="px-4 py-3 text-right">Total Pengeluaran</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <a
                        href={buildWhatsAppShareUrl(c.whatsapp, `Halo ${c.name},`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-emerald-700 hover:underline"
                      >
                        <MessageCircle className="h-3 w-3" />
                        {c.whatsapp}
                      </a>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="text-xs text-slate-700">{c.address || '-'}</div>
                      {c.notes && (
                        <div className="mt-0.5 text-xs italic text-slate-500">
                          Catatan: {c.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top font-mono font-semibold text-slate-900 tabular-nums">
                      {c.total_transactions ?? 0}x
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      <div className="font-mono font-bold text-blue-900 tabular-nums">
                        {formatIDR(c.total_spend ?? 0)}
                      </div>
                      {(c.total_unpaid ?? 0) > 0 && (
                        <div className="font-mono text-[11px] text-amber-700">
                          Piutang: {formatIDR(c.total_unpaid ?? 0)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openHistory(c)}
                          aria-label={`Riwayat laundry ${c.name}`}
                          title="Riwayat Laundry"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                        >
                          <History className="h-3.5 w-3.5" />
                          Riwayat
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit pelanggan ${c.name}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          aria-label={`Hapus pelanggan ${c.name}`}
                          className="rounded-lg border border-slate-200 p-2 text-red-600 hover:bg-red-50"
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
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Data Pelanggan' : 'Tambah Pelanggan Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="cust-name" className="block text-xs font-semibold text-slate-700">
              Nama Pelanggan
            </label>
            <input
              id="cust-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Rina Kartika"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label htmlFor="cust-wa" className="block text-xs font-semibold text-slate-700">
              Nomor WhatsApp
            </label>
            <input
              id="cust-wa"
              type="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="081234567890"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label htmlFor="cust-addr" className="block text-xs font-semibold text-slate-700">
              Alamat
            </label>
            <input
              id="cust-addr"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat lengkap pelanggan"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="cust-notes" className="block text-xs font-semibold text-slate-700">
              Catatan Khusus Pelanggan
            </label>
            <textarea
              id="cust-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferensi parfum, lipatan, atau instruksi khusus..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pelanggan'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(historyCustomer)}
        onClose={() => setHistoryCustomer(null)}
        title={`Riwayat Laundry: ${historyCustomer?.name ?? ''}`}
        subtitle={historyCustomer ? `WhatsApp: ${historyCustomer.whatsapp}` : ''}
        maxWidthClass="max-w-2xl"
      >
        {loadingHistory ? (
          <p className="py-6 text-center text-sm text-slate-500">Memuat riwayat transaksi...</p>
        ) : historyRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Pelanggan ini belum memiliki riwayat transaksi laundry.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {historyRows.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryCustomer(null);
                      onOpenReceipt(tx);
                    }}
                    className="font-mono text-xs font-bold text-blue-900 hover:underline"
                  >
                    {tx.invoice_number}
                  </button>
                  <p className="text-xs text-slate-700">
                    {tx.service_name} ({tx.quantity} {tx.unit}) · {tx.order_status}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">{tx.transaction_date}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold text-slate-900">{formatIDR(tx.total_amount)}</p>
                  <p className="text-xs text-slate-600">{tx.payment_status}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
