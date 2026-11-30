import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Plus, Save, Trash2, UserPlus } from 'lucide-react';
import type { ShopSettings, UserAccount } from '../types';
import { apiFetch, compressImageFile } from '../utils/api';

interface SettingsViewProps {
  settings: ShopSettings;
  currentUser: UserAccount;
  onSettingsUpdated: (next: ShopSettings) => void;
  onUserUpdated: (next: UserAccount) => void;
  onNavigate: (tab: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsView({
  settings,
  currentUser,
  onSettingsUpdated,
  onUserUpdated,
  onNavigate,
  onNotify,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<'usaha' | 'operasional' | 'akun'>('usaha');

  const [shopName, setShopName] = useState(settings.shop_name);
  const [logoUrl, setLogoUrl] = useState(settings.logo_url);
  const [address, setAddress] = useState(settings.address);
  const [whatsapp, setWhatsapp] = useState(settings.whatsapp);
  const [receiptHeader, setReceiptHeader] = useState(settings.receipt_header);
  const [receiptFooter, setReceiptFooter] = useState(settings.receipt_footer);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(settings.payment_methods);
  const [newMethod, setNewMethod] = useState('');
  const [units, setUnits] = useState<string[]>(settings.units);
  const [newUnit, setNewUnit] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [fullName, setFullName] = useState(currentUser.full_name);
  const [username, setUsername] = useState(currentUser.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'kasir' | 'admin' | 'owner'>('kasir');

  async function loadUsers() {
    if (currentUser.role !== 'admin' && currentUser.role !== 'owner') return;
    try {
      const list = await apiFetch<UserAccount[]>('/api/users');
      setUsers(list);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 400);
      setLogoUrl(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat gambar logo.', 'error');
    }
  }

  async function saveAllSettings(e?: FormEvent) {
    if (e) e.preventDefault();
    if (shopName.trim().length < 2) {
      onNotify('Nama usaha laundry wajib diisi.', 'error');
      return;
    }
    setSavingSettings(true);
    try {
      const updated = await apiFetch<ShopSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          shop_name: shopName.trim(),
          logo_url: logoUrl,
          address: address.trim(),
          whatsapp: whatsapp.trim(),
          receipt_header: receiptHeader.trim(),
          receipt_footer: receiptFooter.trim(),
          payment_methods: paymentMethods,
          units,
        }),
      });
      onSettingsUpdated(updated);
      onNotify('Pengaturan aplikasi berhasil disimpan.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  function addPaymentMethod() {
    const val = newMethod.trim();
    if (!val || paymentMethods.includes(val)) return;
    setPaymentMethods([...paymentMethods, val]);
    setNewMethod('');
  }

  function removePaymentMethod(m: string) {
    if (paymentMethods.length <= 1) {
      onNotify('Minimal harus tersisa 1 metode pembayaran.', 'error');
      return;
    }
    setPaymentMethods(paymentMethods.filter((x) => x !== m));
  }

  function addUnit() {
    const val = newUnit.trim();
    if (!val || units.includes(val)) return;
    setUnits([...units, val]);
    setNewUnit('');
  }

  function removeUnit(u: string) {
    if (units.length <= 1) {
      onNotify('Minimal harus tersisa 1 satuan barang.', 'error');
      return;
    }
    setUnits(units.filter((x) => x !== u));
  }

  async function handleAccountUpdate(e: FormEvent) {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const res = await apiFetch<{ user: UserAccount }>('/api/auth/account', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName.trim(),
          username: username.trim().toLowerCase(),
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      onNotify('Profil akun pengguna diperbarui.', 'success');
      loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui akun.', 'error');
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: newUserName.trim(),
          username: newUserUsername.trim().toLowerCase(),
          password: newUserPassword,
          role: newUserRole,
        }),
      });
      setNewUserName('');
      setNewUserUsername('');
      setNewUserPassword('');
      onNotify('Akun pengguna baru berhasil ditambahkan.', 'success');
      loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah pengguna.', 'error');
    }
  }

  async function handleDeleteUser(u: UserAccount) {
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
      onNotify(`Akun "${u.username}" dihapus.`, 'success');
      loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus akun.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-2">
        <button
          type="button"
          onClick={() => setActiveTab('usaha')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'usaha'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Profil Usaha & Format Nota
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('operasional')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'operasional'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Metode Bayar, Satuan & Tarif
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('akun')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'akun'
              ? 'bg-blue-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Pengaturan Akun Pengguna
        </button>
      </div>

      {activeTab === 'usaha' && (
        <form onSubmit={saveAllSettings} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-5 border-b border-slate-100 pb-5">
            <img
              src={logoUrl}
              alt={shopName}
              referrerPolicy="no-referrer"
              className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
            />
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">Logo Usaha Laundry</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Ditampilkan pada sidebar aplikasi dan kepala nota transaksi.
              </p>
              <div className="mt-2.5 flex items-center gap-3">
                <label
                  htmlFor="shop-logo-input"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Ganti Logo
                </label>
                <input
                  id="shop-logo-input"
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => setLogoUrl('/src/assets/images/laundry_brand_emblem_1796027952370.jpg')}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Gunakan Logo Default
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-shop-name" className="block text-xs font-semibold text-slate-700">
                Nama Usaha Laundry
              </label>
              <input
                id="set-shop-name"
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                required
              />
            </div>

            <div>
              <label htmlFor="set-shop-wa" className="block text-xs font-semibold text-slate-700">
                Nomor WhatsApp Usaha
              </label>
              <input
                id="set-shop-wa"
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="set-shop-addr" className="block text-xs font-semibold text-slate-700">
                Alamat Usaha
              </label>
              <input
                id="set-shop-addr"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="set-receipt-header" className="block text-xs font-semibold text-slate-700">
                Format Nota — Teks Header / Slogan
              </label>
              <input
                id="set-receipt-header"
                type="text"
                value={receiptHeader}
                onChange={(e) => setReceiptHeader(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="set-receipt-footer" className="block text-xs font-semibold text-slate-700">
                Format Nota — Catatan Footer
              </label>
              <textarea
                id="set-receipt-footer"
                rows={2}
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Profil & Format Nota'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'operasional' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">Metode Pembayaran</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newMethod}
                onChange={(e) => setNewMethod(e.target.value)}
                placeholder="Tambah metode (misal: Debit BCA)"
                aria-label="Metode pembayaran baru"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addPaymentMethod}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-4 w-4" />
                Tambah
              </button>
            </div>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {paymentMethods.map((m) => (
                <div key={m} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <span className="font-medium text-slate-800">{m}</span>
                  <button
                    type="button"
                    onClick={() => removePaymentMethod(m)}
                    aria-label={`Hapus metode ${m}`}
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => saveAllSettings()}
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Save className="h-4 w-4" />
              Simpan Perubahan
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">Satuan Barang & Layanan</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Tambah satuan (misal: karpet, botol)"
                aria-label="Satuan barang baru"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addUnit}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-4 w-4" />
                Tambah
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {units.map((u) => (
                <div
                  key={u}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <span className="font-medium text-slate-800">{u}</span>
                  <button
                    type="button"
                    onClick={() => removeUnit(u)}
                    aria-label={`Hapus satuan ${u}`}
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => saveAllSettings()}
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Save className="h-4 w-4" />
              Simpan Perubahan
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Harga Seluruh Layanan & Kategori Pengeluaran
              </h3>
              <p className="text-xs text-slate-500">
                Kelola tarif layanan laundry dan kategori pengeluaran operasional melalui modul khusus.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('services')}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Buka Harga Layanan
              </button>
              <button
                type="button"
                onClick={() => onNavigate('expenses')}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Buka Kategori Pengeluaran
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'akun' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAccountUpdate}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-6"
          >
            <h3 className="font-display text-base font-bold text-slate-900">
              Profil & Password Akun Anda
            </h3>
            <div>
              <label htmlFor="acc-fullname" className="block text-xs font-semibold text-slate-700">
                Nama Lengkap
              </label>
              <input
                id="acc-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="acc-username" className="block text-xs font-semibold text-slate-700">
                Username Login
              </label>
              <input
                id="acc-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="acc-curr-pw" className="block text-xs font-semibold text-slate-700">
                  Password Saat Ini (Jika ganti password)
                </label>
                <input
                  id="acc-curr-pw"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="acc-new-pw" className="block text-xs font-semibold text-slate-700">
                  Password Baru (Opsional)
                </label>
                <input
                  id="acc-new-pw"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingAccount}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingAccount ? 'Menyimpan...' : 'Perbarui Akun Saya'}
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-6">
            <h3 className="font-display text-base font-bold text-slate-900">
              Daftar Akun Kasir & Admin
            </h3>

            {(currentUser.role === 'admin' || currentUser.role === 'owner') && (
              <form onSubmit={handleCreateUser} className="grid grid-cols-1 gap-2.5 rounded-lg bg-slate-50 p-3.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Nama lengkap staf"
                  aria-label="Nama lengkap staf"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  required
                />
                <input
                  type="text"
                  value={newUserUsername}
                  onChange={(e) => setNewUserUsername(e.target.value)}
                  placeholder="Username login"
                  aria-label="Username login staf"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  required
                />
                <input
                  type="password"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Password (min. 6 karakter)"
                  aria-label="Password staf"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  required
                />
                <div className="flex gap-2">
                  <select
                    aria-label="Peran staf"
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as 'kasir' | 'admin' | 'owner')}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="kasir">Kasir</option>
                    <option value="admin">Admin</option>
                    {currentUser.role === 'owner' && <option value="owner">Owner</option>}
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {users.map((u) => (
                <div key={u.id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <div>
                    <div className="font-semibold text-slate-900">{u.full_name}</div>
                    <div className="text-xs text-slate-500">
                      @{u.username} · {u.role === 'owner' ? 'Owner' : u.role === 'admin' ? 'Administrator' : 'Kasir'}
                    </div>
                  </div>
                  {(currentUser.role === 'admin' || currentUser.role === 'owner') &&
                    u.id !== currentUser.id &&
                    (currentUser.role === 'owner' || u.role !== 'owner') && (
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(u)}
                      aria-label={`Hapus akun ${u.username}`}
                      className="rounded p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
