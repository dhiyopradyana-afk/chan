import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Edit2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { InventoryItem, InventoryLog, ShopSettings } from '../types';
import { apiFetch } from '../utils/api';
import { calculateInventoryValuation, formatIDR, isLowStock } from '../utils/laundryLogic';
import { Modal } from '../components/Modal';

interface InventoryViewProps {
  items: InventoryItem[];
  logs: InventoryLog[];
  settings: ShopSettings;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function InventoryView({
  items,
  logs,
  settings,
  onRefresh,
  onNotify,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Sabun deterjen');
  const [stock, setStock] = useState('0');
  const [unit, setUnit] = useState(settings.units[0] ?? 'pcs');
  const [minStock, setMinStock] = useState('2');
  const [unitCost, setUnitCost] = useState('0');
  const [saving, setSaving] = useState(false);

  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjustType, setAdjustType] = useState<'masuk' | 'keluar'>('masuk');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  const lowStockItems = useMemo(() => items.filter(isLowStock), [items]);
  const totalValuation = useMemo(() => calculateInventoryValuation(items), [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) => i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)
    );
  }, [items, search]);

  function openCreate() {
    setEditing(null);
    setName('');
    setCategory('Sabun deterjen');
    setStock('1');
    setUnit(settings.units[0] ?? 'pcs');
    setMinStock('2');
    setUnitCost('0');
    setModalOpen(true);
  }

  function openEdit(item: InventoryItem) {
    setEditing(item);
    setName(item.name);
    setCategory(item.category);
    setStock(String(item.stock));
    setUnit(item.unit);
    setMinStock(String(item.min_stock));
    setUnitCost(String(item.unit_cost));
    setModalOpen(true);
  }

  async function handleSaveItem(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2 || !category.trim() || !unit.trim()) {
      onNotify('Nama barang, kategori, dan satuan wajib diisi.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category: category.trim(),
        stock: Math.max(0, Number(stock) || 0),
        unit: unit.trim(),
        min_stock: Math.max(0, Number(minStock) || 0),
        unit_cost: Math.max(0, Math.round(Number(unitCost) || 0)),
      };
      if (editing) {
        await apiFetch(`/api/inventory/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify(`Barang "${payload.name}" diperbarui.`, 'success');
      } else {
        await apiFetch('/api/inventory', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Barang "${payload.name}" ditambahkan ke stok.`, 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data stok.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAdjustStock(e: FormEvent) {
    e.preventDefault();
    if (!adjustItem) return;
    if (!Number(adjustQty) || Number(adjustQty) <= 0) {
      onNotify('Jumlah mutasi harus lebih dari 0.', 'error');
      return;
    }
    setAdjusting(true);
    try {
      await apiFetch(`/api/inventory/${adjustItem.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          type: adjustType,
          quantity: Number(adjustQty),
          note: adjustNote.trim(),
        }),
      });
      onNotify(
        `Stok "${adjustItem.name}" (${adjustType === 'masuk' ? '+' : '-'}${adjustQty} ${adjustItem.unit}) tercatat.`,
        'success'
      );
      setAdjustItem(null);
      setAdjustQty('1');
      setAdjustNote('');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui stok.', 'error');
    } finally {
      setAdjusting(false);
    }
  }

  async function handleDelete(item: InventoryItem) {
    try {
      await apiFetch(`/api/inventory/${item.id}`, { method: 'DELETE' });
      onNotify(`Barang "${item.name}" dihapus.`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus barang.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Total Jenis Perlengkapan</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {items.length} item
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Stok Hampir Habis</span>
          <p
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              lowStockItems.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {lowStockItems.length} item
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Nilai Persediaan Barang</span>
          <p className="mt-1 font-mono text-xl font-bold text-blue-900 tabular-nums">
            {formatIDR(totalValuation)}
          </p>
        </div>
      </div>

      {lowStockItems.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="text-xs text-amber-900">
            <p className="font-semibold">Notifikasi Stok Mencapai Batas Minimum:</p>
            <p className="mt-0.5">
              {lowStockItems
                .map((i) => `${i.name} (tersisa ${i.stock} ${i.unit}, min ${i.min_stock} ${i.unit})`)
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama barang atau kategori..."
            aria-label="Cari stok barang"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-900"
          />
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Tambah Barang Baru
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada data barang persediaan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Nama Barang</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Stok Tersedia</th>
                  <th className="px-4 py-3 text-right">Batas Minimum</th>
                  <th className="px-4 py-3 text-right">Nilai Persediaan</th>
                  <th className="px-4 py-3 text-right">Mutasi & Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const low = isLowStock(item);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        {low && (
                          <div className="text-xs font-semibold text-amber-700">
                            Stok hampir habis
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{item.category}</td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${
                          low ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {item.stock} {item.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-500">
                        {item.min_stock} {item.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-800 tabular-nums">
                        {formatIDR(item.stock * item.unit_cost)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustItem(item);
                              setAdjustType('masuk');
                              setAdjustQty('1');
                              setAdjustNote('');
                            }}
                            aria-label={`Stok masuk ${item.name}`}
                            title="Barang Masuk (+)"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <ArrowUpCircle className="h-3.5 w-3.5" />
                            Masuk
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustItem(item);
                              setAdjustType('keluar');
                              setAdjustQty('1');
                              setAdjustNote('');
                            }}
                            aria-label={`Stok keluar ${item.name}`}
                            title="Barang Keluar (-)"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <ArrowDownCircle className="h-3.5 w-3.5" />
                            Keluar
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            aria-label={`Edit barang ${item.name}`}
                            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            aria-label={`Hapus barang ${item.name}`}
                            className="rounded-lg border border-slate-200 p-2 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 font-display text-base font-bold text-slate-900">
          Riwayat Barang Masuk & Keluar
        </h3>
        {logs.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada riwayat mutasi stok.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Waktu</th>
                  <th className="px-3 py-2.5">Nama Barang</th>
                  <th className="px-3 py-2.5">Jenis</th>
                  <th className="px-3 py-2.5 text-right">Jumlah</th>
                  <th className="px-3 py-2.5">Keterangan</th>
                  <th className="px-3 py-2.5">Oleh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.slice(0, 20).map((log) => (
                  <tr key={log.id}>
                    <td className="px-3 py-2 font-mono text-slate-500">{log.created_at}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{log.item_name}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`font-semibold ${
                          log.type === 'masuk' ? 'text-emerald-700' : 'text-blue-900'
                        }`}
                      >
                        {log.type === 'masuk' ? 'Barang Masuk' : 'Barang Keluar'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                      {log.type === 'masuk' ? '+' : '-'}
                      {log.quantity}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{log.note}</td>
                    <td className="px-3 py-2 text-slate-500">{log.created_by}</td>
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
        title={editing ? 'Edit Barang Persediaan' : 'Tambah Barang Persediaan Baru'}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div>
            <label htmlFor="inv-name" className="block text-xs font-semibold text-slate-700">
              Nama Barang
            </label>
            <input
              id="inv-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Deterjen Cair Konsentrat"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="inv-cat" className="block text-xs font-semibold text-slate-700">
                Kategori Barang
              </label>
              <input
                id="inv-cat"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Gas / Deterjen / Parfum / Plastik"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                required
              />
            </div>

            <div>
              <label htmlFor="inv-unit" className="block text-xs font-semibold text-slate-700">
                Satuan Barang
              </label>
              <select
                id="inv-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                {settings.units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {!editing && (
              <div>
                <label htmlFor="inv-stock" className="block text-xs font-semibold text-slate-700">
                  Stok Awal
                </label>
                <input
                  id="inv-stock"
                  type="number"
                  step="0.1"
                  min="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                  required
                />
              </div>
            )}
            <div>
              <label htmlFor="inv-min" className="block text-xs font-semibold text-slate-700">
                Batas Minimum
              </label>
              <input
                id="inv-min"
                type="number"
                step="0.1"
                min="0"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                required
              />
            </div>
            <div className={editing ? 'sm:col-span-2' : ''}>
              <label htmlFor="inv-cost" className="block text-xs font-semibold text-slate-700">
                Harga per Satuan (Rp)
              </label>
              <input
                id="inv-cost"
                type="number"
                min="0"
                step="500"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                required
              />
            </div>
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
              {saving ? 'Menyimpan...' : 'Simpan Barang'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={adjustType === 'masuk' ? 'Catat Barang Masuk' : 'Catat Barang Keluar'}
        subtitle={
          adjustItem
            ? `${adjustItem.name} · Stok saat ini: ${adjustItem.stock} ${adjustItem.unit}`
            : ''
        }
      >
        {adjustItem && (
          <form onSubmit={handleAdjustStock} className="space-y-4">
            <div>
              <label htmlFor="adj-qty" className="block text-xs font-semibold text-slate-700">
                Jumlah ({adjustItem.unit})
              </label>
              <input
                id="adj-qty"
                type="number"
                step="0.1"
                min="0.1"
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                required
              />
            </div>
            <div>
              <label htmlFor="adj-note" className="block text-xs font-semibold text-slate-700">
                Keterangan
              </label>
              <input
                id="adj-note"
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder={
                  adjustType === 'masuk'
                    ? 'Contoh: Restock mingguan dari supplier'
                    : 'Contoh: Pemakaian shift pagi'
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={adjusting}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {adjusting ? 'Menyimpan...' : 'Simpan Mutasi'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
