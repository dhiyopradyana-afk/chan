import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Edit2, Eye, FolderPlus, ImagePlus, Plus, Search, Trash2 } from 'lucide-react';
import type { Expense, ExpenseCategory, ShopSettings } from '../types';
import { apiFetch, compressImageFile } from '../utils/api';
import {
  calculateExpensePeriodTotals,
  formatIDR,
  getJakartaDateString,
} from '../utils/laundryLogic';
import { Modal } from '../components/Modal';

interface ExpensesViewProps {
  expenses: Expense[];
  categories: ExpenseCategory[];
  settings: ShopSettings;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function ExpensesView({
  expenses,
  categories,
  settings,
  onRefresh,
  onNotify,
}: ExpensesViewProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [itemName, setItemName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState(settings.units[0] ?? 'pcs');
  const [unitPrice, setUnitPrice] = useState('');
  const [expenseDate, setExpenseDate] = useState(getJakartaDateString());
  const [notes, setNotes] = useState('');
  const [proofImage, setProofImage] = useState('');
  const [saving, setSaving] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editingCat, setEditingCat] = useState<ExpenseCategory | null>(null);
  const [editCatName, setEditCatName] = useState('');

  const [previewProof, setPreviewProof] = useState<Expense | null>(null);

  const periodTotals = useMemo(() => calculateExpensePeriodTotals(expenses), [expenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (catFilter !== 'ALL' && e.category_name !== catFilter) return false;
      const day = e.expense_date.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      if (q) {
        return (
          e.item_name.toLowerCase().includes(q) ||
          e.category_name.toLowerCase().includes(q) ||
          e.notes.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [expenses, search, catFilter, dateFrom, dateTo]);

  const autoTotalCost = useMemo(
    () => Math.round((Number(quantity) || 0) * (Number(unitPrice) || 0)),
    [quantity, unitPrice]
  );

  function openCreate() {
    setEditing(null);
    setItemName('');
    setCategoryId(categories[0] ? String(categories[0].id) : '');
    setQuantity('1');
    setUnit(settings.units[0] ?? 'pcs');
    setUnitPrice('');
    setExpenseDate(getJakartaDateString());
    setNotes('');
    setProofImage('');
    setModalOpen(true);
  }

  function openEdit(exp: Expense) {
    setEditing(exp);
    setItemName(exp.item_name);
    setCategoryId(exp.category_id ? String(exp.category_id) : categories[0] ? String(categories[0].id) : '');
    setQuantity(String(exp.quantity));
    setUnit(exp.unit);
    setUnitPrice(String(exp.unit_price));
    setExpenseDate(exp.expense_date.slice(0, 10));
    setNotes(exp.notes);
    setProofImage(exp.proof_image || '');
    setModalOpen(true);
  }

  async function handleProofChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900);
      setProofImage(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses gambar.', 'error');
    }
  }

  async function handleSaveExpense(e: FormEvent) {
    e.preventDefault();
    if (itemName.trim().length < 2 || !Number(quantity) || Number(quantity) <= 0) {
      onNotify('Nama barang/kebutuhan dan kuantitas wajib diisi.', 'error');
      return;
    }
    const cat = categories.find((c) => String(c.id) === categoryId);
    setSaving(true);
    try {
      const payload = {
        item_name: itemName.trim(),
        category_id: cat ? cat.id : null,
        category_name: cat ? cat.name : 'Pengeluaran lainnya',
        quantity: Number(quantity),
        unit: unit.trim() || 'pcs',
        unit_price: Math.max(0, Math.round(Number(unitPrice) || 0)),
        expense_date: expenseDate,
        notes: notes.trim(),
        proof_image: proofImage,
      };
      if (editing) {
        await apiFetch(`/api/expenses/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('Pengeluaran berhasil diperbarui.', 'success');
      } else {
        await apiFetch('/api/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('Pengeluaran baru berhasil dicatat.', 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteExpense(exp: Expense) {
    try {
      await apiFetch(`/api/expenses/${exp.id}`, { method: 'DELETE' });
      onNotify(`Pengeluaran "${exp.item_name}" dihapus.`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus pengeluaran.', 'error');
    }
  }

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    if (newCatName.trim().length < 2) return;
    try {
      await apiFetch('/api/expense-categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      setNewCatName('');
      onNotify('Kategori pengeluaran ditambahkan.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah kategori.', 'error');
    }
  }

  async function handleUpdateCategory(cat: ExpenseCategory) {
    if (editCatName.trim().length < 2) return;
    try {
      await apiFetch(`/api/expense-categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editCatName.trim() }),
      });
      setEditingCat(null);
      onNotify('Kategori diperbarui.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah kategori.', 'error');
    }
  }

  async function handleDeleteCategory(cat: ExpenseCategory) {
    try {
      await apiFetch(`/api/expense-categories/${cat.id}`, { method: 'DELETE' });
      onNotify(`Kategori "${cat.name}" dihapus.`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus kategori.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Pengeluaran Hari Ini</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {formatIDR(periodTotals.daily)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Pengeluaran 7 Hari Terakhir</span>
          <p className="mt-1 font-mono text-xl font-bold text-blue-900 tabular-nums">
            {formatIDR(periodTotals.weekly)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Pengeluaran Bulan Ini</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {formatIDR(periodTotals.monthly)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari barang, kategori, catatan..."
              aria-label="Cari pengeluaran"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-900"
            />
          </div>

          <select
            aria-label="Filter kategori pengeluaran"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Dari tanggal pengeluaran"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-700"
          />
          <input
            type="date"
            aria-label="Sampai tanggal pengeluaran"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-700"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4" />
            Kelola Kategori
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Catat Pengeluaran
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada pengeluaran yang tercatat pada filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Kebutuhan / Barang</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Qty & Harga</th>
                  <th className="px-4 py-3 text-right">Total Biaya</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {exp.expense_date}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{exp.item_name}</div>
                      {exp.notes && <div className="text-xs text-slate-500">{exp.notes}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {exp.category_name}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600">
                      {exp.quantity} {exp.unit} × {formatIDR(exp.unit_price)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {formatIDR(exp.total_cost)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {exp.proof_image && (
                          <button
                            type="button"
                            onClick={() => setPreviewProof(exp)}
                            aria-label={`Lihat bukti pembayaran ${exp.item_name}`}
                            className="rounded-lg border border-slate-200 p-2 text-blue-900 hover:bg-blue-50"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          aria-label={`Edit pengeluaran ${exp.item_name}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp)}
                          aria-label={`Hapus pengeluaran ${exp.item_name}`}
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
        title={editing ? 'Edit Pengeluaran Operasional' : 'Catat Pengeluaran Baru'}
        subtitle="Total biaya dihitung otomatis dari kuantitas dan harga satuan."
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label htmlFor="exp-item-name" className="block text-xs font-semibold text-slate-700">
              Nama Barang / Kebutuhan
            </label>
            <input
              id="exp-item-name"
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Contoh: Beli Gas LPG 12kg"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="exp-cat" className="block text-xs font-semibold text-slate-700">
                Kategori Pengeluaran
              </label>
              <select
                id="exp-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-date" className="block text-xs font-semibold text-slate-700">
                Tanggal Pengeluaran
              </label>
              <input
                id="exp-date"
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="exp-qty" className="block text-xs font-semibold text-slate-700">
                Jumlah / Qty
              </label>
              <input
                id="exp-qty"
                type="number"
                step="0.1"
                min="0.1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                required
              />
            </div>
            <div>
              <label htmlFor="exp-unit" className="block text-xs font-semibold text-slate-700">
                Satuan
              </label>
              <select
                id="exp-unit"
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
            <div>
              <label htmlFor="exp-price" className="block text-xs font-semibold text-slate-700">
                Harga Satuan (Rp)
              </label>
              <input
                id="exp-price"
                type="number"
                min="0"
                step="500"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="210000"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <span className="font-medium text-slate-600">Total Biaya (Otomatis)</span>
            <span className="font-mono text-base font-bold text-blue-900 tabular-nums">
              {formatIDR(autoTotalCost)}
            </span>
          </div>

          <div>
            <label htmlFor="exp-notes" className="block text-xs font-semibold text-slate-700">
              Keterangan (Opsional)
            </label>
            <textarea
              id="exp-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan atau nama pemasok..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="exp-proof" className="block text-xs font-semibold text-slate-700">
              Foto Bukti Pembayaran (Opsional)
            </label>
            <div className="mt-1.5 flex items-center gap-3">
              <label
                htmlFor="exp-proof"
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ImagePlus className="h-4 w-4" />
                {proofImage ? 'Ganti Foto Bukti' : 'Upload Foto Bukti'}
              </label>
              <input
                id="exp-proof"
                type="file"
                accept="image/*"
                onChange={handleProofChange}
                className="sr-only"
              />
              {proofImage && (
                <button
                  type="button"
                  onClick={() => setProofImage('')}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Hapus foto
                </button>
              )}
            </div>
            {proofImage && (
              <img
                src={proofImage}
                alt="Preview bukti pembayaran"
                className="mt-2 h-28 w-auto rounded-lg border border-slate-200 object-cover"
              />
            )}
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
              {saving ? 'Menyimpan...' : 'Simpan Pengeluaran'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Kelola Kategori Pengeluaran"
        subtitle="Tambah, edit, atau hapus kategori pengeluaran operasional."
      >
        <form onSubmit={handleAddCategory} className="mb-4 flex gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Nama kategori baru..."
            aria-label="Nama kategori baru"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
          <button
            type="submit"
            className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            Tambah
          </button>
        </form>

        <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
              {editingCat?.id === c.id ? (
                <div className="flex flex-1 items-center gap-2">
                  <input
                    type="text"
                    value={editCatName}
                    onChange={(e) => setEditCatName(e.target.value)}
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleUpdateCategory(c)}
                    className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCat(null)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <>
                  <span className="font-medium text-slate-800">{c.name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(c);
                        setEditCatName(c.name);
                      }}
                      aria-label={`Edit kategori ${c.name}`}
                      className="rounded p-1.5 text-slate-600 hover:bg-slate-100"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(c)}
                      aria-label={`Hapus kategori ${c.name}`}
                      className="rounded p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </Modal>

      <Modal
        open={Boolean(previewProof)}
        onClose={() => setPreviewProof(null)}
        title="Foto Bukti Pembayaran"
        subtitle={previewProof ? `${previewProof.item_name} · ${previewProof.expense_date}` : ''}
      >
        {previewProof?.proof_image && (
          <img
            src={previewProof.proof_image}
            alt={`Bukti ${previewProof.item_name}`}
            className="mx-auto max-h-[65vh] w-auto rounded-lg border border-slate-200 object-contain"
          />
        )}
      </Modal>
    </div>
  );
}
