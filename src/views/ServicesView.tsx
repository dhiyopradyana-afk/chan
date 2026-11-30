import { useState, type FormEvent } from 'react';
import { Edit2, Plus, Search, Trash2 } from 'lucide-react';
import type { ServiceItem, ShopSettings } from '../types';
import { apiFetch } from '../utils/api';
import { formatIDR } from '../utils/laundryLogic';
import { Modal } from '../components/Modal';

interface ServicesViewProps {
  services: ServiceItem[];
  settings: ShopSettings;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function ServicesView({ services, settings, onRefresh, onNotify }: ServicesViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState(settings.units[0] ?? 'kg');
  const [customUnit, setCustomUnit] = useState('');
  const [estimatedDuration, setEstimatedDuration] = useState('24 jam');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const filtered = services.filter((s) =>
    s.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  function openCreate() {
    setEditing(null);
    setName('');
    setPrice('');
    setUnit(settings.units[0] ?? 'kg');
    setCustomUnit('');
    setEstimatedDuration('24 jam');
    setIsActive(true);
    setModalOpen(true);
  }

  function openEdit(svc: ServiceItem) {
    setEditing(svc);
    setName(svc.name);
    setPrice(String(svc.price));
    if (settings.units.includes(svc.unit)) {
      setUnit(svc.unit);
      setCustomUnit('');
    } else {
      setUnit('__custom__');
      setCustomUnit(svc.unit);
    }
    setEstimatedDuration(svc.estimated_duration);
    setIsActive(svc.is_active !== 0);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const resolvedUnit = unit === '__custom__' ? customUnit.trim() : unit;
    if (name.trim().length < 2 || !resolvedUnit || !estimatedDuration.trim()) {
      onNotify('Lengkapi nama layanan, satuan, dan estimasi waktu.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        price: Math.max(0, Math.round(Number(price) || 0)),
        unit: resolvedUnit,
        estimated_duration: estimatedDuration.trim(),
        is_active: isActive ? 1 : 0,
      };
      if (editing) {
        await apiFetch(`/api/services/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify(`Layanan "${payload.name}" berhasil diperbarui.`, 'success');
      } else {
        await apiFetch('/api/services', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Layanan "${payload.name}" berhasil ditambahkan.`, 'success');
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan layanan.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(svc: ServiceItem) {
    try {
      await apiFetch(`/api/services/${svc.id}`, { method: 'DELETE' });
      onNotify(`Layanan "${svc.name}" dihapus.`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus layanan.', 'error');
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
            placeholder="Cari nama layanan laundry..."
            aria-label="Cari layanan"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-900"
          />
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Tambah Layanan
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada layanan laundry terdaftar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Nama Layanan</th>
                  <th className="px-4 py-3 text-right">Harga Layanan</th>
                  <th className="px-4 py-3">Satuan</th>
                  <th className="px-4 py-3">Estimasi Pengerjaan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((svc) => (
                  <tr key={svc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{svc.name}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-blue-900 tabular-nums">
                      {formatIDR(svc.price)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">/ {svc.unit}</td>
                    <td className="px-4 py-3 text-slate-600">{svc.estimated_duration}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold ${
                          svc.is_active !== 0 ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {svc.is_active !== 0 ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(svc)}
                          aria-label={`Edit layanan ${svc.name}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(svc)}
                          aria-label={`Hapus layanan ${svc.name}`}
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
        title={editing ? 'Edit Layanan Laundry' : 'Tambah Layanan Baru'}
        subtitle="Atur tarif, satuan, dan estimasi waktu pengerjaan secara bebas."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="svc-name" className="block text-xs font-semibold text-slate-700">
              Nama Layanan
            </label>
            <input
              id="svc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Cuci Karpet"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="svc-price" className="block text-xs font-semibold text-slate-700">
                Harga (Rp)
              </label>
              <input
                id="svc-price"
                type="number"
                min="0"
                step="500"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="7000"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
                required
              />
            </div>

            <div>
              <label htmlFor="svc-unit" className="block text-xs font-semibold text-slate-700">
                Satuan Harga
              </label>
              <select
                id="svc-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                {settings.units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
                <option value="__custom__">Satuan lainnya...</option>
              </select>
            </div>
          </div>

          {unit === '__custom__' && (
            <div>
              <label htmlFor="svc-custom-unit" className="block text-xs font-semibold text-slate-700">
                Nama Satuan Kustom
              </label>
              <input
                id="svc-custom-unit"
                type="text"
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value)}
                placeholder="Contoh: setel / karpet"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                required
              />
            </div>
          )}

          <div>
            <label htmlFor="svc-est" className="block text-xs font-semibold text-slate-700">
              Estimasi Waktu Pengerjaan
            </label>
            <input
              id="svc-est"
              type="text"
              value={estimatedDuration}
              onChange={(e) => setEstimatedDuration(e.target.value)}
              placeholder="Contoh: 48 jam atau 2 hari"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              required
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-900"
            />
            Tampilkan layanan di menu Kasir
          </label>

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
              {saving ? 'Menyimpan...' : 'Simpan Layanan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
